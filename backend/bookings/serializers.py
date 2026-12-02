"""
bookings/serializers.py
=======================
Serializers for Hall info, gallery images, availability, manual date blocking,
and Booking lifecycle (Phase 4 & Phase 5).
"""

from rest_framework import serializers
from .models import (
    BlockedDate,
    Booking,
    ConfirmationPolicy,
    FunctionType,
    Hall,
    HallImage,
)
from .services import get_today_ist


class HallImageSerializer(serializers.ModelSerializer):
    image_url = serializers.SerializerMethodField()

    class Meta:
        model = HallImage
        fields = ["id", "image_url", "caption", "is_primary", "display_order"]

    def get_image_url(self, obj) -> str:
        request = self.context.get("request")
        if not obj.image:
            return ""
        url = obj.image.url
        return request.build_absolute_uri(url) if request else url


class HallSerializer(serializers.ModelSerializer):
    images = HallImageSerializer(many=True, read_only=True)
    samaj_logo_url = serializers.SerializerMethodField()

    class Meta:
        model = Hall
        fields = [
            "id",
            "name",
            "address",
            "description",
            "capacity",
            "booking_price",
            "advance_amount",
            "confirmation_policy",
            "pending_expiry_hours",
            "payment_rules",
            "cancellation_rules",
            "contact_phone",
            "contact_email",
            "samaj_logo_url",
            "images",
            "is_active",
            "updated_at",
        ]

    def get_samaj_logo_url(self, obj) -> str | None:
        request = self.context.get("request")
        if not obj.samaj_logo:
            return None
        url = obj.samaj_logo.url
        return request.build_absolute_uri(url) if request else url


class BlockedDateSerializer(serializers.ModelSerializer):
    blocked_by_name = serializers.SerializerMethodField()
    hall_name = serializers.CharField(source="hall.name", read_only=True)

    class Meta:
        model = BlockedDate
        fields = [
            "id",
            "hall",
            "hall_name",
            "blocked_date",
            "reason",
            "blocked_by_name",
            "is_active",
            "created_at",
        ]

    def get_blocked_by_name(self, obj) -> str:
        return obj.blocked_by.full_name if obj.blocked_by else "Admin"


class BlockDateCreateSerializer(serializers.Serializer):
    """Validates admin request to manually block a hall date."""

    blocked_date = serializers.DateField(required=False)
    date = serializers.DateField(required=False)
    reason = serializers.CharField(
        max_length=255,
        min_length=3,
        error_messages={
            "blank": "Please enter a reason for blocking this date.",
            "min_length": "Reason must be at least 3 characters.",
        },
    )

    def validate(self, attrs):
        target_date = attrs.get("blocked_date") or attrs.get("date")
        if not target_date:
            raise serializers.ValidationError({
                "date": "A date in YYYY-MM-DD format is required."
            })

        today = get_today_ist()
        if target_date < today:
            raise serializers.ValidationError({
                "date": "Cannot block a past date."
            })

        attrs["target_date"] = target_date
        attrs["reason"] = attrs["reason"].strip()
        return attrs


# ─── Phase 5: Booking Serializers ─────────────────────────────────────────────

class BookingCreateSerializer(serializers.Serializer):
    """Validates a customer's booking request submission."""

    booking_date = serializers.DateField()
    function_type = serializers.ChoiceField(choices=FunctionType.choices)
    function_description = serializers.CharField(
        required=False, allow_blank=True, max_length=1500, default=""
    )
    customer_address = serializers.CharField(
        required=False, allow_blank=True, max_length=500, default=""
    )
    full_name = serializers.CharField(required=False, allow_blank=True, max_length=150)

    def validate_booking_date(self, value):
        today = get_today_ist()
        if value < today:
            raise serializers.ValidationError("Selected booking date cannot be in the past.")
        return value


class BookingSerializer(serializers.ModelSerializer):
    hall_name = serializers.CharField(source="hall.name", read_only=True)
    hall_address = serializers.CharField(source="hall.address", read_only=True)
    customer_name = serializers.CharField(source="user.full_name", read_only=True)
    customer_mobile = serializers.CharField(source="user.mobile_number", read_only=True)
    customer_email = serializers.EmailField(source="user.email", read_only=True)
    function_type_display = serializers.CharField(
        source="get_function_type_display", read_only=True
    )
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    approved_by_name = serializers.SerializerMethodField()
    rejected_by_name = serializers.SerializerMethodField()
    cancelled_by_name = serializers.SerializerMethodField()
    amount_paid = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    balance_amount = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    payment_status = serializers.CharField(read_only=True)
    is_advance_satisfied = serializers.BooleanField(read_only=True)
    is_fully_paid = serializers.BooleanField(read_only=True)

    class Meta:
        model = Booking
        fields = [
            "id",
            "booking_reference",
            "hall",
            "hall_name",
            "hall_address",
            "booking_date",
            "function_type",
            "function_type_display",
            "function_description",
            "customer_name",
            "customer_mobile",
            "customer_email",
            "customer_address",
            "status",
            "status_display",
            "payment_status",
            "total_amount",
            "advance_amount_required",
            "amount_paid",
            "balance_amount",
            "is_advance_satisfied",
            "is_fully_paid",
            "admin_notes",
            "rejection_reason",
            "cancellation_reason",
            "approved_by_name",
            "approved_at",
            "rejected_by_name",
            "rejected_at",
            "cancelled_by_name",
            "cancelled_at",
            "pending_expires_at",
            "created_at",
            "updated_at",
        ]

    def get_approved_by_name(self, obj) -> str | None:
        return obj.approved_by.full_name if obj.approved_by else None

    def get_rejected_by_name(self, obj) -> str | None:
        return obj.rejected_by.full_name if obj.rejected_by else None

    def get_cancelled_by_name(self, obj) -> str | None:
        return obj.cancelled_by.full_name if obj.cancelled_by else None


class BookingApproveSerializer(serializers.Serializer):
    admin_notes = serializers.CharField(required=False, allow_blank=True, default="", max_length=1000)


class BookingRejectSerializer(serializers.Serializer):
    rejection_reason = serializers.CharField(min_length=3, max_length=1000)
    admin_notes = serializers.CharField(required=False, allow_blank=True, default="", max_length=1000)


class BookingCancelSerializer(serializers.Serializer):
    cancellation_reason = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=1000
    )
    admin_notes = serializers.CharField(required=False, allow_blank=True, default="", max_length=1000)


class HallSettingsUpdateSerializer(serializers.ModelSerializer):
    """Validates admin updates to Samaj Wadi properties, pricing, rules & logo."""

    remove_logo = serializers.BooleanField(required=False, default=False, write_only=True)

    class Meta:
        model = Hall
        fields = [
            "name",
            "address",
            "description",
            "capacity",
            "booking_price",
            "advance_amount",
            "confirmation_policy",
            "pending_expiry_hours",
            "payment_rules",
            "cancellation_rules",
            "contact_phone",
            "contact_email",
            "samaj_logo",
            "remove_logo",
        ]

    def validate_name(self, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("Hall name must be at least 2 characters.")
        return cleaned

    def validate_address(self, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 5:
            raise serializers.ValidationError("Address must be at least 5 characters.")
        return cleaned

    def validate_capacity(self, value: int) -> int:
        if value < 1:
            raise serializers.ValidationError("Capacity must be at least 1.")
        return value

    def validate_pending_expiry_hours(self, value: int) -> int:
        if value < 1 or value > 720:
            raise serializers.ValidationError("Pending expiry hours must be between 1 and 720.")
        return value

    def validate(self, attrs):
        instance: Hall | None = getattr(self, "instance", None)
        booking_price = attrs.get(
            "booking_price",
            instance.booking_price if instance else 0,
        )
        advance_amount = attrs.get(
            "advance_amount",
            instance.advance_amount if instance else 0,
        )
        if booking_price < 0:
            raise serializers.ValidationError({"booking_price": "Booking price cannot be negative."})
        if advance_amount < 0:
            raise serializers.ValidationError({"advance_amount": "Advance amount cannot be negative."})
        if advance_amount > booking_price:
            raise serializers.ValidationError({
                "advance_amount": "Advance amount cannot exceed the total booking price."
            })
        policy = attrs.get(
            "confirmation_policy",
            instance.confirmation_policy if instance else ConfirmationPolicy.ADVANCE,
        )
        if policy not in ConfirmationPolicy.values:
            raise serializers.ValidationError({"confirmation_policy": "Invalid confirmation policy."})
        return attrs
