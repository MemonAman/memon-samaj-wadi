"""
receipts/views.py
=================
Official Digital Pavti endpoints:
  - GET  /api/receipts/<booking_id>/          → Metadata + QR base64 (auto-generates if CONFIRMED)
  - GET  /api/receipts/<booking_id>/download/ → Binary PDF Pavti stream
  - GET  /api/receipts/verify/<code>/         → Public QR verification (limited non-PII info)
  - GET  /api/admin/receipts/                 → Admin list of all receipts & confirmed bookings
  - POST /api/admin/receipts/<booking_id>/reprint/ → Admin reprint/regenerate with reason
"""

import uuid

from django.db.models import Q
from django.http import HttpResponse
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminUser
from bookings.models import Booking, BookingStatus
from .models import Receipt
from .serializers import ReceiptSerializer
from .services import (
    ReceiptServiceError,
    generate_or_refresh_receipt_for_booking,
    render_pavti_pdf_bytes,
)


def _get_client_ip(request) -> str | None:
    x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if x_forwarded_for:
        return x_forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def _get_authorized_booking(user, booking_id: int) -> tuple[Booking | None, Response | None]:
    try:
        booking = (
            Booking.objects.select_related("hall", "user")
            .prefetch_related("payments")
            .get(pk=booking_id)
        )
    except Booking.DoesNotExist:
        return None, Response(
            {
                "success": False,
                "error": {"code": "BOOKING_NOT_FOUND", "message": "Booking not found."},
            },
            status=status.HTTP_404_NOT_FOUND,
        )

    if not user.is_admin and booking.user_id != user.id:
        return None, Response(
            {
                "success": False,
                "error": {"code": "FORBIDDEN", "message": "Not authorized for this receipt."},
            },
            status=status.HTTP_403_FORBIDDEN,
        )

    return booking, None


class ReceiptDetailView(APIView):
    """
    GET /api/receipts/<booking_id>/
    Return receipt details, QR verification image, and reprint history.
    Automatically generates the receipt if the booking is CONFIRMED.
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, booking_id: int):
        booking, err_resp = _get_authorized_booking(request.user, booking_id)
        if err_resp:
            return err_resp

        receipt = Receipt.objects.filter(booking=booking).prefetch_related("reprints__reprinted_by").first()
        if not receipt:
            if booking.status != BookingStatus.CONFIRMED:
                return Response(
                    {
                        "success": False,
                        "error": {
                            "code": "RECEIPT_NOT_AVAILABLE",
                            "message": (
                                f"Official Pavti is issued only after booking is CONFIRMED "
                                f"(current status: {booking.get_status_display()})."
                            ),
                        },
                    },
                    status=status.HTTP_409_CONFLICT,
                )
            try:
                receipt = generate_or_refresh_receipt_for_booking(
                    booking=booking,
                    issued_by=request.user if request.user.is_admin else None,
                    ip_address=_get_client_ip(request),
                )
            except ReceiptServiceError as exc:
                return Response(
                    {"success": False, "error": {"code": exc.code, "message": exc.message}},
                    status=exc.status_code,
                )

        return Response({
            "success": True,
            "receipt": ReceiptSerializer(receipt).data,
        })


class ReceiptDownloadPDFView(APIView):
    """
    GET /api/receipts/<booking_id>/download/
    Stream the official PDF Pavti file (application/pdf).
    """
    permission_classes = [IsAuthenticated]

    def get(self, request, booking_id: int):
        booking, err_resp = _get_authorized_booking(request.user, booking_id)
        if err_resp:
            return err_resp

        if booking.status != BookingStatus.CONFIRMED:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "RECEIPT_NOT_AVAILABLE",
                        "message": "PDF Pavti is only available for CONFIRMED bookings.",
                    },
                },
                status=status.HTTP_409_CONFLICT,
            )

        receipt = Receipt.objects.filter(booking=booking).first()
        if not receipt or not receipt.pdf_file:
            receipt = generate_or_refresh_receipt_for_booking(
                booking=booking,
                issued_by=request.user if request.user.is_admin else None,
                ip_address=_get_client_ip(request),
            )

        try:
            with receipt.pdf_file.open("rb") as f:
                pdf_bytes = f.read()
        except Exception:  # noqa: BLE001
            pdf_bytes = render_pavti_pdf_bytes(receipt)

        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="{receipt.receipt_number}.pdf"'
        return response


class ReceiptVerifyPublicView(APIView):
    """
    GET /api/receipts/verify/<code>/
    Public QR verification endpoint.
    Accepts either UUID qr_verification_code or receipt_number (e.g. RCP-2026-000001).
    Exposes ONLY safe non-PII verification fields (no customer phone/email/address/amounts).
    """
    permission_classes = [AllowAny]

    def get(self, request, code: str):
        cleaned = code.strip()
        receipt = None

        try:
            parsed_uuid = uuid.UUID(cleaned)
            receipt = (
                Receipt.objects.select_related("booking", "booking__hall")
                .filter(qr_verification_code=parsed_uuid)
                .first()
            )
        except ValueError:
            receipt = (
                Receipt.objects.select_related("booking", "booking__hall")
                .filter(receipt_number__iexact=cleaned)
                .first()
            )

        if not receipt:
            return Response(
                {
                    "success": True,
                    "valid": False,
                    "message": "Invalid or unrecognized Pavti receipt code.",
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        booking = receipt.booking
        is_valid = booking.status == BookingStatus.CONFIRMED

        return Response({
            "success": True,
            "valid": is_valid,
            "message": (
                "Verified Official Memon Samaj Wadi Pavti."
                if is_valid
                else f"Receipt exists, but booking status is {booking.get_status_display()}."
            ),
            "receipt": {
                "receipt_number": receipt.receipt_number,
                "booking_reference": booking.booking_reference,
                "booking_date": booking.booking_date.isoformat(),
                "hall_name": booking.hall.name,
                "booking_status": booking.status,
                "booking_status_display": booking.get_status_display(),
                "issued_at": receipt.issued_at.isoformat(),
            },
        })


# ─── Admin Receipt Management Endpoints ──────────────────────────────────────

class AdminReceiptsListView(APIView):
    """
    GET /api/admin/receipts/?search=
    Lists all official Pavtis and any CONFIRMED bookings still missing a receipt.
    """
    permission_classes = [IsAdminUser]

    def get(self, request):
        search = request.query_params.get("search", "").strip()
        qs = (
            Receipt.objects.select_related("booking", "booking__hall", "booking__user")
            .prefetch_related("booking__payments", "reprints__reprinted_by")
            .order_by("-issued_at")
        )
        if search:
            qs = qs.filter(
                Q(receipt_number__icontains=search)
                | Q(booking__booking_reference__icontains=search)
                | Q(booking__user__full_name__icontains=search)
                | Q(booking__user__mobile_number__icontains=search)
            )

        pending_confirmed = (
            Booking.objects.filter(status=BookingStatus.CONFIRMED, receipt__isnull=True)
            .select_related("user", "hall")
            .order_by("-booking_date")
        )
        missing_list = [
            {
                "booking_id": b.id,
                "booking_reference": b.booking_reference,
                "booking_date": b.booking_date.isoformat(),
                "customer_name": b.user.full_name,
                "customer_mobile": b.user.mobile_number,
            }
            for b in pending_confirmed
        ]

        return Response({
            "success": True,
            "count": qs.count(),
            "receipts": ReceiptSerializer(qs, many=True).data,
            "confirmed_without_receipt": missing_list,
        })


class AdminReprintReceiptView(APIView):
    """
    POST /api/admin/receipts/<booking_id>/reprint/
    Generate (if missing) or reprint/regenerate PDF Pavti with audit trail & reason.
    """
    permission_classes = [IsAdminUser]

    def post(self, request, booking_id: int):
        booking, err_resp = _get_authorized_booking(request.user, booking_id)
        if err_resp:
            return err_resp

        reason = str(request.data.get("reason", "")).strip()
        existed = Receipt.objects.filter(booking=booking).exists()

        try:
            receipt = generate_or_refresh_receipt_for_booking(
                booking=booking,
                issued_by=request.user,
                is_reprint=existed,
                reprint_reason=reason,
                ip_address=_get_client_ip(request),
            )
        except ReceiptServiceError as exc:
            return Response(
                {"success": False, "error": {"code": exc.code, "message": exc.message}},
                status=exc.status_code,
            )

        return Response({
            "success": True,
            "message": (
                f"Pavti {receipt.receipt_number} reprinted and updated."
                if existed
                else f"Official Pavti {receipt.receipt_number} generated."
            ),
            "receipt": ReceiptSerializer(receipt).data,
        })
