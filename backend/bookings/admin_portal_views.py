"""
bookings/admin_portal_views.py
==============================
Phase 8 Admin Portal APIs:
- Live Dashboard KPIs & Monthly Booking/Revenue Charts
- Reports (Daily / Monthly / Yearly / Custom) & CSV / PDF Export
- Hall Settings Configuration & Gallery Image Management
"""

from django.db import transaction
from django.http import HttpResponse
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminUser
from common.models import AuditAction, record_audit
from common.utils import first_serializer_error, get_client_ip
from .models import Hall, HallImage
from .reports import (
    build_dashboard_payload,
    build_report_payload,
    render_report_csv,
    render_report_pdf,
)
from .serializers import HallImageSerializer, HallSerializer, HallSettingsUpdateSerializer
from .services import get_active_hall


# ─── Dashboard KPIs & Charts ──────────────────────────────────────────────────

class AdminDashboardView(APIView):
    """GET /api/admin/dashboard/?months=6"""

    permission_classes = [IsAdminUser]

    def get(self, request):
        raw_months = request.query_params.get("months", "6")
        try:
            months_count = int(raw_months)
        except ValueError:
            months_count = 6

        payload = build_dashboard_payload(months_count=months_count)
        return Response({"success": True, **payload})


# ─── Reports & Exports ────────────────────────────────────────────────────────

class AdminReportView(APIView):
    """GET /api/admin/reports/?period=monthly&month=YYYY-MM&status=ALL"""

    permission_classes = [IsAdminUser]

    def get(self, request):
        try:
            report = build_report_payload(request.query_params)
        except ValueError as exc:
            return Response(
                {
                    "success": False,
                    "error": {"code": "INVALID_REPORT_FILTER", "message": str(exc)},
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response({"success": True, "report": report})


class AdminReportExportView(APIView):
    """GET /api/admin/reports/export/<csv|pdf>/?period=..."""

    permission_classes = [IsAdminUser]

    def get(self, request, export_format: str):
        fmt = export_format.strip().lower()
        if fmt not in ("csv", "pdf"):
            return Response(
                {
                    "success": False,
                    "error": {"code": "UNSUPPORTED_FORMAT", "message": "Use 'csv' or 'pdf'."},
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            report = build_report_payload(request.query_params)
        except ValueError as exc:
            return Response(
                {
                    "success": False,
                    "error": {"code": "INVALID_REPORT_FILTER", "message": str(exc)},
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        filename_base = f"MSW-Report-{report['start_date']}-to-{report['end_date']}"
        if fmt == "csv":
            data = render_report_csv(report)
            response = HttpResponse(data, content_type="text/csv; charset=utf-8")
            response["Content-Disposition"] = f'attachment; filename="{filename_base}.csv"'
            return response

        pdf_bytes = render_report_pdf(report)
        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="{filename_base}.pdf"'
        return response


# ─── Hall Settings & Gallery Management ───────────────────────────────────────

class AdminHallSettingsView(APIView):
    """
    GET   /api/admin/hall/ – Full hall config & gallery for Admin Settings
    PATCH /api/admin/hall/ – Update hall properties, pricing, rules & logo
    """

    permission_classes = [IsAdminUser]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def _get_or_bootstrap_hall(self) -> Hall:
        hall = get_active_hall()
        if hall is None:
            hall = Hall.objects.order_by("id").first()
        if hall is None:
            hall = Hall.objects.create(is_active=True)
        return hall

    def get(self, request):
        hall = self._get_or_bootstrap_hall()
        return Response({
            "success": True,
            "hall": HallSerializer(hall, context={"request": request}).data,
        })

    def patch(self, request):
        hall = self._get_or_bootstrap_hall()
        before_snapshot = {
            "name": hall.name,
            "capacity": hall.capacity,
            "booking_price": str(hall.booking_price),
            "advance_amount": str(hall.advance_amount),
            "confirmation_policy": hall.confirmation_policy,
            "pending_expiry_hours": hall.pending_expiry_hours,
        }

        serializer = HallSettingsUpdateSerializer(hall, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": first_serializer_error(
                            serializer.errors, "Invalid hall settings."
                        ),
                        "details": serializer.errors,
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        remove_logo = serializer.validated_data.pop("remove_logo", False)
        updated_hall = serializer.save()
        if remove_logo and updated_hall.samaj_logo:
            updated_hall.samaj_logo.delete(save=False)
            updated_hall.samaj_logo = None
            updated_hall.save(update_fields=["samaj_logo", "updated_at"])

        after_snapshot = {
            "name": updated_hall.name,
            "capacity": updated_hall.capacity,
            "booking_price": str(updated_hall.booking_price),
            "advance_amount": str(updated_hall.advance_amount),
            "confirmation_policy": updated_hall.confirmation_policy,
            "pending_expiry_hours": updated_hall.pending_expiry_hours,
        }

        record_audit(
            action=AuditAction.HALL_SETTINGS_UPDATED,
            entity_type="Hall",
            entity_id=updated_hall.pk,
            description=f"Hall settings updated by {request.user.full_name}.",
            user=request.user,
            ip_address=get_client_ip(request),
            changes={"before": before_snapshot, "after": after_snapshot},
        )

        refreshed = Hall.objects.prefetch_related("images").get(pk=updated_hall.pk)
        return Response({
            "success": True,
            "message": "Hall settings saved successfully.",
            "hall": HallSerializer(refreshed, context={"request": request}).data,
        })


class AdminHallImageUploadView(APIView):
    """POST /api/admin/hall/images/ – Upload a hall gallery image."""

    permission_classes = [IsAdminUser]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        hall = get_active_hall()
        if not hall:
            return Response(
                {
                    "success": False,
                    "error": {"code": "HALL_NOT_FOUND", "message": "No active hall configured."},
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        image_file = request.FILES.get("image")
        if not image_file:
            return Response(
                {
                    "success": False,
                    "error": {"code": "VALIDATION_ERROR", "message": "An image file is required."},
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        caption = (request.data.get("caption") or "").strip()[:150]
        raw_primary = str(request.data.get("is_primary", "")).strip().lower()
        is_primary = raw_primary in ("true", "1", "yes", "on")

        with transaction.atomic():
            if is_primary or not hall.images.exists():
                hall.images.update(is_primary=False)
                is_primary = True
            next_order = hall.images.count() + 1
            img = HallImage.objects.create(
                hall=hall,
                image=image_file,
                caption=caption,
                is_primary=is_primary,
                display_order=next_order,
            )

        record_audit(
            action=AuditAction.HALL_SETTINGS_UPDATED,
            entity_type="HallImage",
            entity_id=img.pk,
            description=f"Hall gallery photo #{img.pk} uploaded by {request.user.full_name}.",
            user=request.user,
            ip_address=get_client_ip(request),
        )

        return Response(
            {
                "success": True,
                "message": "Hall photo uploaded.",
                "image": HallImageSerializer(img, context={"request": request}).data,
            },
            status=status.HTTP_201_CREATED,
        )


class AdminHallImageDeleteView(APIView):
    """DELETE /api/admin/hall/images/<id>/ – Delete a hall gallery image."""

    permission_classes = [IsAdminUser]

    def delete(self, request, pk: int):
        img = HallImage.objects.filter(pk=pk).first()
        if not img:
            return Response(
                {
                    "success": False,
                    "error": {"code": "NOT_FOUND", "message": "Gallery photo not found."},
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        hall = img.hall
        was_primary = img.is_primary
        if img.image:
            img.image.delete(save=False)
        img.delete()

        if was_primary:
            replacement = hall.images.order_by("display_order", "id").first()
            if replacement:
                replacement.is_primary = True
                replacement.save(update_fields=["is_primary"])

        record_audit(
            action=AuditAction.HALL_SETTINGS_UPDATED,
            entity_type="HallImage",
            entity_id=pk,
            description=f"Hall gallery photo #{pk} removed by {request.user.full_name}.",
            user=request.user,
            ip_address=get_client_ip(request),
        )

        return Response({"success": True, "message": "Gallery photo deleted."})


class AdminHallImagePrimaryView(APIView):
    """PATCH /api/admin/hall/images/<id>/primary/ – Set a photo as primary."""

    permission_classes = [IsAdminUser]

    def patch(self, request, pk: int):
        img = HallImage.objects.select_related("hall").filter(pk=pk).first()
        if not img:
            return Response(
                {
                    "success": False,
                    "error": {"code": "NOT_FOUND", "message": "Gallery photo not found."},
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        with transaction.atomic():
            img.hall.images.update(is_primary=False)
            img.is_primary = True
            img.save(update_fields=["is_primary"])

        return Response({
            "success": True,
            "message": "Primary photo updated.",
            "image": HallImageSerializer(img, context={"request": request}).data,
        })
