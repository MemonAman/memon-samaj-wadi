"""
bookings/views.py
=================
Hall info, Availability Calendar, Admin Date Blocking (Phase 4),
and Booking Lifecycle API endpoints (Phase 5).
"""

import logging

from django.db import IntegrityError, transaction
from django.db.models import Q
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminUser
from common.models import AuditAction, record_audit
from .models import ACTIVE_STATUSES, BlockedDate, Booking, BookingStatus
from .serializers import (
    BlockDateCreateSerializer,
    BlockedDateSerializer,
    BookingApproveSerializer,
    BookingCancelSerializer,
    BookingCreateSerializer,
    BookingRejectSerializer,
    BookingSerializer,
    HallSerializer,
)
from .services import (
    BookingServiceError,
    approve_booking,
    build_admin_calendar,
    build_customer_availability,
    cancel_booking,
    create_booking_request,
    expire_stale_pending_bookings,
    get_active_hall,
    parse_month_param,
    reject_booking,
)

logger = logging.getLogger("memon_samaj")


def _get_client_ip(request) -> str | None:
    x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if x_forwarded_for:
        return x_forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def _first_serializer_error(errors: dict, fallback: str) -> str:
    for field, msgs in errors.items():
        if isinstance(msgs, list) and msgs:
            return f"{field}: {msgs[0]}" if field != "non_field_errors" else str(msgs[0])
        return f"{field}: {msgs}"
    return fallback


# ─── Public / Customer Hall Endpoints ─────────────────────────────────────────

class HallDetailView(APIView):
    """
    GET /api/hall/
    Returns active Samaj Wadi hall details, pricing, rules, contact info, and images.
    """
    permission_classes = [AllowAny]

    def get(self, request):
        hall = get_active_hall()
        if not hall:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "HALL_NOT_FOUND",
                        "message": "No active Samaj Wadi hall is configured.",
                    },
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = HallSerializer(hall, context={"request": request})
        return Response({"success": True, "hall": serializer.data})


class HallAvailabilityView(APIView):
    """
    GET /api/hall/availability/?month=YYYY-MM
    Returns day-by-day availability for the requested month in Asia/Kolkata timezone.
    Automatically expires stale pending requests before calculating availability.
    """
    permission_classes = [AllowAny]

    def get(self, request):
        hall = get_active_hall()
        if not hall:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "HALL_NOT_FOUND",
                        "message": "No active Samaj Wadi hall is configured.",
                    },
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            year, month = parse_month_param(request.query_params.get("month"))
        except ValueError as exc:
            return Response(
                {
                    "success": False,
                    "error": {"code": "INVALID_MONTH", "message": str(exc)},
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = build_customer_availability(hall, year, month)
        return Response({"success": True, **data})


# ─── Customer Booking Endpoints (Phase 5) ─────────────────────────────────────

class BookingCreateView(APIView):
    """
    POST /api/bookings/
    Submit a 24-hour hall booking request for a single calendar date.
    Backend re-validates availability atomically inside a PostgreSQL transaction.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        hall = get_active_hall()
        if not hall:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "HALL_NOT_FOUND",
                        "message": "No active hall configured.",
                    },
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = BookingCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_serializer_error(
                            serializer.errors, "Invalid booking form data."
                        ),
                        "details": serializer.errors,
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        # Allow customer to update full_name / address if supplied on the form
        updated_fields = []
        if data.get("full_name") and data["full_name"].strip():
            new_name = data["full_name"].strip()
            if new_name != request.user.full_name:
                request.user.full_name = new_name
                updated_fields.append("full_name")
        if data.get("customer_address") and data["customer_address"].strip():
            new_addr = data["customer_address"].strip()
            if not request.user.address:
                request.user.address = new_addr
                updated_fields.append("address")
        if updated_fields:
            request.user.save(update_fields=updated_fields)

        try:
            booking = create_booking_request(
                user=request.user,
                hall=hall,
                booking_date=data["booking_date"],
                function_type=data["function_type"],
                function_description=data.get("function_description", ""),
                customer_address=data.get("customer_address", ""),
                ip_address=_get_client_ip(request),
            )
        except BookingServiceError as exc:
            return Response(
                {
                    "success": False,
                    "error": {"code": exc.code, "message": exc.message},
                },
                status=exc.status_code,
            )

        return Response(
            {
                "success": True,
                "message": (
                    "Booking request submitted! Please note that this request is PENDING "
                    "and does not confirm the hall until approved by the Samaj administrator."
                ),
                "booking": BookingSerializer(booking).data,
            },
            status=status.HTTP_201_CREATED,
        )


class MyBookingsListView(APIView):
    """
    GET /api/bookings/my/?status=PENDING
    Lists bookings belonging to the authenticated customer.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        expire_stale_pending_bookings()
        qs = (
            Booking.objects.filter(user=request.user)
            .select_related("hall", "user", "approved_by", "rejected_by", "cancelled_by")
            .prefetch_related("payments")
            .order_by("-created_at")
        )

        status_filter = request.query_params.get("status", "").strip().upper()
        if status_filter:
            qs = qs.filter(status=status_filter)

        return Response({
            "success": True,
            "count": qs.count(),
            "bookings": BookingSerializer(qs, many=True).data,
        })


class BookingDetailView(APIView):
    """
    GET /api/bookings/<id>/
    Returns detailed information for a booking (owner or admin only).
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        expire_stale_pending_bookings()
        try:
            booking = (
                Booking.objects.select_related(
                    "hall", "user", "approved_by", "rejected_by", "cancelled_by"
                )
                .prefetch_related("payments")
                .get(pk=pk)
            )
        except Booking.DoesNotExist:
            return Response(
                {
                    "success": False,
                    "error": {"code": "BOOKING_NOT_FOUND", "message": "Booking not found."},
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        if not request.user.is_admin and booking.user_id != request.user.id:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "FORBIDDEN",
                        "message": "You do not have permission to view this booking.",
                    },
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        return Response({
            "success": True,
            "booking": BookingSerializer(booking).data,
        })


class CustomerCancelBookingView(APIView):
    """
    POST /api/bookings/<id>/cancel/
    Allows a customer to cancel their own PENDING or APPROVED booking request.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        serializer = BookingCancelSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_serializer_error(
                            serializer.errors, "Invalid cancellation input."
                        ),
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            booking = cancel_booking(
                booking_id=pk,
                actor=request.user,
                cancellation_reason=serializer.validated_data.get("cancellation_reason", ""),
                is_admin=False,
                ip_address=_get_client_ip(request),
            )
        except BookingServiceError as exc:
            return Response(
                {
                    "success": False,
                    "error": {"code": exc.code, "message": exc.message},
                },
                status=exc.status_code,
            )

        return Response({
            "success": True,
            "message": f"Booking {booking.booking_reference} cancelled and date released.",
            "booking": BookingSerializer(booking).data,
        })


# ─── Admin Calendar & Date Blocking Endpoints ─────────────────────────────────

class AdminCalendarView(APIView):
    """
    GET /api/admin/calendar/?month=YYYY-MM
    Admin-only monthly calendar view with booking details, cancelled history, and blocks.
    """
    permission_classes = [IsAdminUser]

    def get(self, request):
        hall = get_active_hall()
        if not hall:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "HALL_NOT_FOUND",
                        "message": "No active hall configured.",
                    },
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        try:
            year, month = parse_month_param(request.query_params.get("month"))
        except ValueError as exc:
            return Response(
                {
                    "success": False,
                    "error": {"code": "INVALID_MONTH", "message": str(exc)},
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = build_admin_calendar(hall, year, month)
        return Response({"success": True, **data})


class AdminBlockedDateListView(APIView):
    """
    GET /api/admin/calendar/blocks/
    Lists currently active manually blocked dates.
    """
    permission_classes = [IsAdminUser]

    def get(self, request):
        hall = get_active_hall()
        if not hall:
            return Response({"success": True, "blocks": []})

        blocks = BlockedDate.objects.filter(
            hall=hall,
            is_active=True,
        ).select_related("hall", "blocked_by").order_by("blocked_date")

        serializer = BlockedDateSerializer(blocks, many=True)
        return Response({"success": True, "blocks": serializer.data})


class AdminBlockDateView(APIView):
    """
    POST /api/admin/calendar/block/
    Manually block a date so customers cannot request or book it.
    """
    permission_classes = [IsAdminUser]

    def post(self, request):
        hall = get_active_hall()
        if not hall:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "HALL_NOT_FOUND",
                        "message": "No active hall configured.",
                    },
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        serializer = BlockDateCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_serializer_error(
                            serializer.errors, "Invalid block date request."
                        ),
                        "details": serializer.errors,
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        target_date = serializer.validated_data["target_date"]
        reason = serializer.validated_data["reason"]

        try:
            with transaction.atomic():
                expire_stale_pending_bookings(hall=hall)

                existing_booking = (
                    Booking.objects.select_for_update()
                    .filter(
                        hall=hall,
                        booking_date=target_date,
                        status__in=ACTIVE_STATUSES,
                    )
                    .first()
                )
                if existing_booking:
                    return Response(
                        {
                            "success": False,
                            "error": {
                                "code": "DATE_HAS_ACTIVE_BOOKING",
                                "message": (
                                    f"Cannot block {target_date}: active booking "
                                    f"{existing_booking.booking_reference} "
                                    f"({existing_booking.get_status_display()}) exists. "
                                    "Reject or cancel it first."
                                ),
                            },
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                if BlockedDate.objects.filter(
                    hall=hall, blocked_date=target_date, is_active=True
                ).exists():
                    return Response(
                        {
                            "success": False,
                            "error": {
                                "code": "ALREADY_BLOCKED",
                                "message": f"{target_date} is already blocked.",
                            },
                        },
                        status=status.HTTP_409_CONFLICT,
                    )

                blocked = BlockedDate.objects.create(
                    hall=hall,
                    blocked_date=target_date,
                    reason=reason,
                    blocked_by=request.user,
                    is_active=True,
                )

                record_audit(
                    action=AuditAction.DATE_BLOCKED,
                    entity_type="BlockedDate",
                    entity_id=blocked.id,
                    description=f"Admin {request.user.full_name} blocked {target_date}: {reason}",
                    user=request.user,
                    ip_address=_get_client_ip(request),
                    changes={"date": target_date.isoformat(), "reason": reason},
                )
        except IntegrityError:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "ALREADY_BLOCKED",
                        "message": f"{target_date} is already blocked.",
                    },
                },
                status=status.HTTP_409_CONFLICT,
            )

        logger.info("Admin %s blocked date %s (%s)", request.user.mobile_number, target_date, reason)
        return Response(
            {
                "success": True,
                "message": f"Date {target_date} blocked successfully.",
                "block": BlockedDateSerializer(blocked).data,
            },
            status=status.HTTP_201_CREATED,
        )


class AdminUnblockDateView(APIView):
    """
    DELETE /api/admin/calendar/block/<int:pk>/
    Unblocks a previously blocked date (soft-deactivate to preserve audit history).
    """
    permission_classes = [IsAdminUser]

    def delete(self, request, pk: int):
        try:
            blocked = BlockedDate.objects.get(pk=pk, is_active=True)
        except BlockedDate.DoesNotExist:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "BLOCK_NOT_FOUND",
                        "message": "Active blocked date record not found.",
                    },
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        blocked.is_active = False
        blocked.save(update_fields=["is_active", "updated_at"])

        record_audit(
            action=AuditAction.DATE_UNBLOCKED,
            entity_type="BlockedDate",
            entity_id=blocked.id,
            description=(
                f"Admin {request.user.full_name} unblocked {blocked.blocked_date} "
                f"(was: {blocked.reason})."
            ),
            user=request.user,
            ip_address=_get_client_ip(request),
            changes={"date": blocked.blocked_date.isoformat(), "unblocked": True},
        )

        logger.info("Admin %s unblocked date %s", request.user.mobile_number, blocked.blocked_date)
        return Response(
            {
                "success": True,
                "message": f"Date {blocked.blocked_date} is now available again.",
            }
        )


# ─── Admin Booking Management Endpoints (Phase 5) ────────────────────────────

class AdminBookingsListView(APIView):
    """
    GET /api/admin/bookings/?status=&search=&date=
    Admin list of all booking requests with search and filtering.
    """
    permission_classes = [IsAdminUser]

    def get(self, request):
        expire_stale_pending_bookings()
        qs = (
            Booking.objects.select_related(
                "hall", "user", "approved_by", "rejected_by", "cancelled_by"
            )
            .prefetch_related("payments")
            .order_by("-created_at")
        )

        status_filter = request.query_params.get("status", "").strip().upper()
        if status_filter and status_filter != "ALL":
            qs = qs.filter(status=status_filter)

        date_filter = request.query_params.get("date", "").strip()
        if date_filter:
            qs = qs.filter(booking_date=date_filter)

        search = request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(booking_reference__icontains=search)
                | Q(user__full_name__icontains=search)
                | Q(user__mobile_number__icontains=search)
            )

        return Response({
            "success": True,
            "count": qs.count(),
            "bookings": BookingSerializer(qs, many=True).data,
        })


class AdminBookingDetailView(APIView):
    """
    GET /api/admin/bookings/<id>/
    Detailed view of any booking for Samaj administrator.
    """
    permission_classes = [IsAdminUser]

    def get(self, request, pk: int):
        expire_stale_pending_bookings()
        try:
            booking = (
                Booking.objects.select_related(
                    "hall", "user", "approved_by", "rejected_by", "cancelled_by"
                )
                .prefetch_related("payments")
                .get(pk=pk)
            )
        except Booking.DoesNotExist:
            return Response(
                {
                    "success": False,
                    "error": {"code": "BOOKING_NOT_FOUND", "message": "Booking not found."},
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        return Response({
            "success": True,
            "booking": BookingSerializer(booking).data,
        })


class AdminApproveBookingView(APIView):
    """
    POST /api/admin/bookings/<id>/approve/
    Approve a pending booking request.
    """
    permission_classes = [IsAdminUser]

    def post(self, request, pk: int):
        serializer = BookingApproveSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_serializer_error(serializer.errors, "Invalid input."),
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            booking = approve_booking(
                booking_id=pk,
                admin_user=request.user,
                admin_notes=serializer.validated_data.get("admin_notes", ""),
                ip_address=_get_client_ip(request),
            )
        except BookingServiceError as exc:
            return Response(
                {
                    "success": False,
                    "error": {"code": exc.code, "message": exc.message},
                },
                status=exc.status_code,
            )

        return Response({
            "success": True,
            "message": f"Booking {booking.booking_reference} approved.",
            "booking": BookingSerializer(booking).data,
        })


class AdminRejectBookingView(APIView):
    """
    POST /api/admin/bookings/<id>/reject/
    Reject a booking request (requires rejection_reason) and release its date.
    """
    permission_classes = [IsAdminUser]

    def post(self, request, pk: int):
        serializer = BookingRejectSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_serializer_error(
                            serializer.errors, "Rejection reason is required."
                        ),
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            booking = reject_booking(
                booking_id=pk,
                admin_user=request.user,
                rejection_reason=serializer.validated_data["rejection_reason"],
                admin_notes=serializer.validated_data.get("admin_notes", ""),
                ip_address=_get_client_ip(request),
            )
        except BookingServiceError as exc:
            return Response(
                {
                    "success": False,
                    "error": {"code": exc.code, "message": exc.message},
                },
                status=exc.status_code,
            )

        return Response({
            "success": True,
            "message": f"Booking {booking.booking_reference} rejected and date released.",
            "booking": BookingSerializer(booking).data,
        })


class AdminCancelBookingView(APIView):
    """
    POST /api/admin/bookings/<id>/cancel/
    Cancel an active booking with reason and release its date.
    """
    permission_classes = [IsAdminUser]

    def post(self, request, pk: int):
        serializer = BookingCancelSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_serializer_error(
                            serializer.errors, "Invalid cancellation input."
                        ),
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            booking = cancel_booking(
                booking_id=pk,
                actor=request.user,
                cancellation_reason=serializer.validated_data.get("cancellation_reason", ""),
                admin_notes=serializer.validated_data.get("admin_notes", ""),
                is_admin=True,
                ip_address=_get_client_ip(request),
            )
        except BookingServiceError as exc:
            return Response(
                {
                    "success": False,
                    "error": {"code": exc.code, "message": exc.message},
                },
                status=exc.status_code,
            )

        return Response({
            "success": True,
            "message": f"Booking {booking.booking_reference} cancelled and date released.",
            "booking": BookingSerializer(booking).data,
        })



class AdminPendingSummaryView(APIView):
    """
    GET /api/admin/bookings/pending-summary/
    Lightweight endpoint polled by the Admin Dashboard for the sidebar
    red notification badge and live new-booking popup alerts.
    """
    permission_classes = [IsAdminUser]

    def get(self, request):
        expire_stale_pending_bookings()
        pending_qs = (
            Booking.objects.filter(status=BookingStatus.PENDING)
            .select_related("user")
            .order_by("-created_at")
        )
        pending_count = pending_qs.count()
        latest = pending_qs.first()

        latest_payload = None
        if latest:
            latest_payload = {
                "id": latest.id,
                "booking_reference": latest.booking_reference,
                "booking_date": latest.booking_date.isoformat(),
                "customer_name": latest.user.full_name,
                "customer_mobile": latest.user.mobile_number,
                "function_type_display": latest.get_function_type_display(),
                "created_at": latest.created_at.isoformat(),
            }

        return Response({
            "success": True,
            "pending_count": pending_count,
            "latest_pending": latest_payload,
        })
