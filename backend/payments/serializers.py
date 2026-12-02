"""
payments/serializers.py
=======================
Serializers for online (Razorpay) and offline (cash) payment records.
"""

from decimal import Decimal
from rest_framework import serializers
from bookings.services import get_today_ist
from .models import Payment


class PaymentSerializer(serializers.ModelSerializer):
    booking_reference = serializers.CharField(source="booking.booking_reference", read_only=True)
    booking_date = serializers.DateField(source="booking.booking_date", read_only=True)
    customer_name = serializers.CharField(source="booking.user.full_name", read_only=True)
    customer_mobile = serializers.CharField(source="booking.user.mobile_number", read_only=True)
    payment_method_display = serializers.CharField(
        source="get_payment_method_display", read_only=True
    )
    payment_status_display = serializers.CharField(
        source="get_payment_status_display", read_only=True
    )
    received_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = [
            "id",
            "booking",
            "booking_reference",
            "booking_date",
            "customer_name",
            "customer_mobile",
            "payment_method",
            "payment_method_display",
            "payment_status",
            "payment_status_display",
            "amount",
            "razorpay_order_id",
            "razorpay_payment_id",
            "payment_reference",
            "received_by_name",
            "payment_date",
            "notes",
            "created_at",
        ]

    def get_received_by_name(self, obj) -> str | None:
        return obj.received_by.full_name if obj.received_by else None


class CreateOrderSerializer(serializers.Serializer):
    booking_id = serializers.IntegerField(min_value=1)
    amount = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("1.00"))


class VerifyPaymentSerializer(serializers.Serializer):
    razorpay_order_id = serializers.CharField(max_length=100)
    razorpay_payment_id = serializers.CharField(max_length=100)
    razorpay_signature = serializers.CharField(max_length=255)


class OfflinePaymentCreateSerializer(serializers.Serializer):
    booking_id = serializers.IntegerField(min_value=1)
    amount = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=Decimal("1.00"))
    payment_date = serializers.DateField(required=False)
    payment_reference = serializers.CharField(
        max_length=100,
        min_length=2,
        error_messages={"blank": "Cash voucher / receipt reference is required."},
    )
    notes = serializers.CharField(required=False, allow_blank=True, default="", max_length=1000)

    def validate_payment_date(self, value):
        if value > get_today_ist():
            raise serializers.ValidationError("Payment date cannot be in the future.")
        return value
