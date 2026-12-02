"""
payments/views.py
=================
Online (Razorpay) and Offline (Cash) payment endpoints.
"""

from decimal import Decimal

from django.db.models import Q, Sum
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_exempt
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminUser
from bookings.models import Booking
from bookings.serializers import BookingSerializer
from bookings.services import get_today_ist
from .models import Payment, PaymentMethod, PaymentStatus
from .serializers import (
    CreateOrderSerializer,
    OfflinePaymentCreateSerializer,
    PaymentSerializer,
    VerifyPaymentSerializer,
)
from .services import (
    PaymentServiceError,
    create_online_payment_order,
    is_razorpay_configured,
    process_razorpay_webhook,
    record_offline_payment,
    sync_online_payment_status,
    verify_and_complete_online_payment,
)


def _get_client_ip(request) -> str | None:
    x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if x_forwarded_for:
        return x_forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def _first_error(errors: dict, fallback: str) -> str:
    for field, msgs in errors.items():
        if isinstance(msgs, list) and msgs:
            return f"{field}: {msgs[0]}" if field != "non_field_errors" else str(msgs[0])
        return f"{field}: {msgs}"
    return fallback


class CreatePaymentOrderView(APIView):
    """
    POST /api/payments/create-order/
    Create a Razorpay order on the backend for an approved/confirmed booking.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = CreateOrderSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_error(serializer.errors, "Invalid order data."),
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            payment, checkout = create_online_payment_order(
                booking_id=serializer.validated_data["booking_id"],
                user=request.user,
                amount=serializer.validated_data["amount"],
                ip_address=_get_client_ip(request),
            )
        except PaymentServiceError as exc:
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
                "payment": PaymentSerializer(payment).data,
                "razorpay": checkout,
            },
            status=status.HTTP_201_CREATED,
        )


class VerifyPaymentView(APIView):
    """
    POST /api/payments/verify/
    Cryptographically verify Razorpay payment signature before marking payment successful.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = VerifyPaymentSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_error(serializer.errors, "Invalid verification payload."),
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        try:
            payment, confirmed = verify_and_complete_online_payment(
                razorpay_order_id=data["razorpay_order_id"],
                razorpay_payment_id=data["razorpay_payment_id"],
                razorpay_signature=data["razorpay_signature"],
                user=request.user,
                ip_address=_get_client_ip(request),
            )
        except PaymentServiceError as exc:
            return Response(
                {
                    "success": False,
                    "error": {"code": exc.code, "message": exc.message},
                },
                status=exc.status_code,
            )

        booking = Booking.objects.select_related(
            "hall", "user", "approved_by", "rejected_by", "cancelled_by"
        ).prefetch_related("payments").get(pk=payment.booking_id)

        return Response({
            "success": True,
            "message": (
                "Payment verified and booking is now CONFIRMED!"
                if confirmed
                else "Payment verified successfully."
            ),
            "booking_confirmed": confirmed,
            "payment": PaymentSerializer(payment).data,
            "booking": BookingSerializer(booking).data,
        })


@method_decorator(csrf_exempt, name="dispatch")
class RazorpayWebhookView(APIView):
    """
    POST /api/payments/webhook/
    Trusted server-to-server Razorpay webhook handler (verified via X-Razorpay-Signature).
    """
    permission_classes = [AllowAny]

    def post(self, request):
        sig = request.META.get("HTTP_X_RAZORPAY_SIGNATURE", "")
        try:
            outcome = process_razorpay_webhook(request.body, sig)
        except PaymentServiceError as exc:
            return Response(
                {"success": False, "error": {"code": exc.code, "message": exc.message}},
                status=exc.status_code,
            )
        return Response({"success": True, "outcome": outcome})


class SyncPaymentStatusView(APIView):
    """
    POST /api/payments/<payment_id>/sync/
    Reconcile a PENDING online payment directly with Razorpay's Orders API.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request, payment_id: int):
        try:
            payment, confirmed, message = sync_online_payment_status(
                payment_id=payment_id,
                user=request.user,
                ip_address=_get_client_ip(request),
            )
        except PaymentServiceError as exc:
            return Response(
                {"success": False, "error": {"code": exc.code, "message": exc.message}},
                status=exc.status_code,
            )

        booking = Booking.objects.select_related(
            "hall", "user", "approved_by", "rejected_by", "cancelled_by"
        ).prefetch_related("payments").get(pk=payment.booking_id)

        return Response({
            "success": True,
            "message": message,
            "booking_confirmed": confirmed,
            "payment": PaymentSerializer(payment).data,
            "booking": BookingSerializer(booking).data,
        })


class BookingPaymentsListView(APIView):
    """
    GET /api/payments/<booking_id>/
    Returns payment history and balance summary for a specific booking (owner or admin).
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, booking_id: int):
        try:
            booking = (
                Booking.objects.select_related("hall", "user")
                .prefetch_related("payments", "payments__received_by")
                .get(pk=booking_id)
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
                    "error": {"code": "FORBIDDEN", "message": "Not authorized."},
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        payments = booking.payments.select_related("received_by").order_by("-created_at")
        return Response({
            "success": True,
            "razorpay_enabled": is_razorpay_configured(),
            "summary": {
                "booking_id": booking.id,
                "booking_reference": booking.booking_reference,
                "booking_status": booking.status,
                "payment_status": booking.payment_status,
                "confirmation_policy": booking.hall.confirmation_policy,
                "total_amount": str(booking.total_amount),
                "advance_amount_required": str(booking.advance_amount_required),
                "amount_paid": str(booking.amount_paid),
                "balance_amount": str(booking.balance_amount),
                "is_advance_satisfied": booking.is_advance_satisfied,
                "is_fully_paid": booking.is_fully_paid,
            },
            "payments": PaymentSerializer(payments, many=True).data,
        })


# ─── Admin Payment Endpoints ──────────────────────────────────────────────────

class AdminPaymentsListView(APIView):
    """
    GET /api/admin/payments/?method=&status=&search=
    Lists all payment transactions across bookings with aggregate totals.
    """
    permission_classes = [IsAdminUser]

    def get(self, request):
        qs = Payment.objects.select_related(
            "booking", "booking__user", "received_by"
        ).order_by("-created_at")

        method = request.query_params.get("method", "").strip().upper()
        if method and method != "ALL":
            qs = qs.filter(payment_method=method)

        pstatus = request.query_params.get("status", "").strip().upper()
        if pstatus and pstatus != "ALL":
            qs = qs.filter(payment_status=pstatus)

        search = request.query_params.get("search", "").strip()
        if search:
            qs = qs.filter(
                Q(booking__booking_reference__icontains=search)
                | Q(booking__user__full_name__icontains=search)
                | Q(booking__user__mobile_number__icontains=search)
                | Q(razorpay_payment_id__icontains=search)
                | Q(payment_reference__icontains=search)
            )

        success_qs = Payment.objects.filter(payment_status=PaymentStatus.SUCCESS)
        total_collected = success_qs.aggregate(total=Sum("amount"))["total"] or Decimal("0.00")
        online_collected = (
            success_qs.filter(payment_method=PaymentMethod.ONLINE).aggregate(total=Sum("amount"))["total"]
            or Decimal("0.00")
        )
        offline_collected = (
            success_qs.filter(payment_method=PaymentMethod.OFFLINE).aggregate(total=Sum("amount"))["total"]
            or Decimal("0.00")
        )

        return Response({
            "success": True,
            "summary": {
                "total_collected": str(total_collected),
                "online_collected": str(online_collected),
                "offline_collected": str(offline_collected),
            },
            "count": qs.count(),
            "payments": PaymentSerializer(qs, many=True).data,
        })


class AdminRecordOfflinePaymentView(APIView):
    """
    POST /api/admin/payments/offline/
    Admin records cash payment received at the Samaj office.
    """
    permission_classes = [IsAdminUser]

    def post(self, request):
        serializer = OfflinePaymentCreateSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_error(serializer.errors, "Invalid offline payment data."),
                        "details": serializer.errors,
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        payment_date = data.get("payment_date") or get_today_ist()

        try:
            payment, confirmed = record_offline_payment(
                booking_id=data["booking_id"],
                admin_user=request.user,
                amount=data["amount"],
                payment_date=payment_date,
                payment_reference=data["payment_reference"],
                notes=data.get("notes", ""),
                ip_address=_get_client_ip(request),
            )
        except PaymentServiceError as exc:
            return Response(
                {
                    "success": False,
                    "error": {"code": exc.code, "message": exc.message},
                },
                status=exc.status_code,
            )

        booking = Booking.objects.select_related(
            "hall", "user", "approved_by", "rejected_by", "cancelled_by"
        ).prefetch_related("payments").get(pk=payment.booking_id)

        return Response(
            {
                "success": True,
                "message": (
                    f"Cash payment of ₹{payment.amount} recorded and booking {booking.booking_reference} confirmed."
                    if confirmed
                    else f"Cash payment of ₹{payment.amount} recorded for {booking.booking_reference}."
                ),
                "booking_confirmed": confirmed,
                "payment": PaymentSerializer(payment).data,
                "booking": BookingSerializer(booking).data,
            },
            status=status.HTTP_201_CREATED,
        )
