"""
accounts/admin_views.py
=======================
Admin User Management API endpoints (Phase 8):
- GET   /api/admin/users/       -> Search & list registered users with booking/payment summaries
- GET   /api/admin/users/<id>/  -> Detailed user profile & complete booking history
- PATCH /api/admin/users/<id>/  -> Enable/suspend user access with audit trail
"""

from decimal import Decimal

from django.db.models import Count, Max, Q, Sum
from django.db.models.functions import Coalesce
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from bookings.models import BookingStatus
from bookings.serializers import BookingSerializer
from common.models import AuditAction, record_audit
from common.utils import get_client_ip
from payments.models import PaymentStatus
from .models import User, UserRole
from .permissions import IsAdminUser


def _serialize_admin_user_row(user: User) -> dict:
    return {
        "id": user.id,
        "full_name": user.full_name,
        "mobile_number": user.mobile_number,
        "email": user.email or "",
        "address": user.address or "",
        "role": user.role,
        "is_active": user.is_active,
        "created_at": user.created_at.isoformat(),
        "last_login": user.last_login.isoformat() if user.last_login else None,
        "bookings_count": getattr(user, "bookings_count", 0) or 0,
        "confirmed_count": getattr(user, "confirmed_count", 0) or 0,
        "total_spent": str(getattr(user, "total_spent", Decimal("0.00")) or Decimal("0.00")),
        "last_booking_date": (
            user.last_booking_date.isoformat()
            if getattr(user, "last_booking_date", None)
            else None
        ),
    }


def _annotated_users_qs():
    return User.objects.annotate(
        bookings_count=Count("bookings", distinct=True),
        confirmed_count=Count(
            "bookings",
            filter=Q(bookings__status=BookingStatus.CONFIRMED),
            distinct=True,
        ),
        total_spent=Coalesce(
            Sum(
                "bookings__payments__amount",
                filter=Q(bookings__payments__payment_status=PaymentStatus.SUCCESS),
            ),
            Decimal("0.00"),
        ),
        last_booking_date=Max("bookings__booking_date"),
    )


class AdminUsersListView(APIView):
    """GET /api/admin/users/ – Search users by name/mobile/email with booking metrics."""

    permission_classes = [IsAdminUser]

    def get(self, request):
        search = (request.query_params.get("search") or "").strip()
        role_filter = (request.query_params.get("role") or "CUSTOMER").strip().upper()
        active_filter = (request.query_params.get("is_active") or "ALL").strip().lower()

        qs = _annotated_users_qs().order_by("-created_at")

        if role_filter in (UserRole.CUSTOMER, UserRole.ADMIN):
            qs = qs.filter(role=role_filter)

        if active_filter == "true":
            qs = qs.filter(is_active=True)
        elif active_filter == "false":
            qs = qs.filter(is_active=False)

        if search:
            qs = qs.filter(
                Q(full_name__icontains=search)
                | Q(mobile_number__icontains=search)
                | Q(email__icontains=search)
            )

        users = list(qs[:200])
        return Response({
            "success": True,
            "count": len(users),
            "users": [_serialize_admin_user_row(u) for u in users],
        })


class AdminUserDetailView(APIView):
    """
    GET   /api/admin/users/<id>/ – Full user profile + booking history
    PATCH /api/admin/users/<id>/ – Activate/suspend user account
    """

    permission_classes = [IsAdminUser]

    def get(self, request, pk: int):
        user = _annotated_users_qs().filter(pk=pk).first()
        if not user:
            return Response(
                {
                    "success": False,
                    "error": {"code": "NOT_FOUND", "message": "User not found."},
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        bookings = (
            user.bookings.select_related("hall", "approved_by", "rejected_by", "cancelled_by")
            .prefetch_related("payments")
            .order_by("-booking_date", "-created_at")
        )
        return Response({
            "success": True,
            "user": _serialize_admin_user_row(user),
            "bookings": BookingSerializer(bookings, many=True).data,
        })

    def patch(self, request, pk: int):
        target = User.objects.filter(pk=pk).first()
        if not target:
            return Response(
                {
                    "success": False,
                    "error": {"code": "NOT_FOUND", "message": "User not found."},
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        is_active = request.data.get("is_active")
        if not isinstance(is_active, bool):
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": "Field 'is_active' (boolean) is required.",
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if target.pk == request.user.pk and not is_active:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "SELF_SUSPEND_FORBIDDEN",
                        "message": "You cannot suspend your own currently signed-in admin account.",
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if target.role == UserRole.ADMIN and not is_active:
            other_active_admins = User.objects.filter(
                role=UserRole.ADMIN, is_active=True
            ).exclude(pk=target.pk)
            if not other_active_admins.exists():
                return Response(
                    {
                        "success": False,
                        "error": {
                            "code": "LAST_ADMIN_FORBIDDEN",
                            "message": "Cannot suspend the last active administrator.",
                        },
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

        prev_state = target.is_active
        reason = (request.data.get("reason") or "").strip()

        if prev_state != is_active:
            target.is_active = is_active
            target.save(update_fields=["is_active", "updated_at"])
            state_label = "reactivated" if is_active else "suspended"
            record_audit(
                action=AuditAction.USER_ACCESS_CHANGED,
                entity_type="User",
                entity_id=target.pk,
                description=(
                    f"User {target.full_name} ({target.mobile_number}) access {state_label} "
                    f"by {request.user.full_name}."
                    + (f" Reason: {reason}" if reason else "")
                ),
                user=request.user,
                ip_address=get_client_ip(request),
                changes={"is_active": {"before": prev_state, "after": is_active}, "reason": reason},
            )

        refreshed = _annotated_users_qs().get(pk=target.pk)
        return Response({
            "success": True,
            "message": f"User account {'activated' if refreshed.is_active else 'suspended'}.",
            "user": _serialize_admin_user_row(refreshed),
        })
