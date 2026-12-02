"""
receipts/serializers.py
=======================
Serializers for official digital Pavti receipts, reprint history, and public QR verification.
"""

from rest_framework import serializers
from .models import Receipt, ReceiptReprint
from .services import build_qr_verify_url, generate_qr_base64_data_uri


class ReceiptReprintSerializer(serializers.ModelSerializer):
    reprinted_by_name = serializers.SerializerMethodField()

    class Meta:
        model = ReceiptReprint
        fields = ["id", "reprinted_by_name", "reason", "reprinted_at"]

    def get_reprinted_by_name(self, obj) -> str:
        return obj.reprinted_by.full_name if obj.reprinted_by else "Admin"


class ReceiptSerializer(serializers.ModelSerializer):
    booking_id = serializers.IntegerField(source="booking.id", read_only=True)
    booking_reference = serializers.CharField(source="booking.booking_reference", read_only=True)
    booking_date = serializers.DateField(source="booking.booking_date", read_only=True)
    booking_status = serializers.CharField(source="booking.status", read_only=True)
    function_type_display = serializers.CharField(
        source="booking.get_function_type_display", read_only=True
    )
    hall_name = serializers.CharField(source="booking.hall.name", read_only=True)
    customer_name = serializers.CharField(source="booking.user.full_name", read_only=True)
    customer_mobile = serializers.CharField(source="booking.user.mobile_number", read_only=True)
    total_amount = serializers.DecimalField(
        source="booking.total_amount", max_digits=10, decimal_places=2, read_only=True
    )
    amount_paid = serializers.DecimalField(
        source="booking.amount_paid", max_digits=10, decimal_places=2, read_only=True
    )
    balance_amount = serializers.DecimalField(
        source="booking.balance_amount", max_digits=10, decimal_places=2, read_only=True
    )
    payment_status = serializers.CharField(source="booking.payment_status", read_only=True)
    verify_url = serializers.SerializerMethodField()
    qr_image_base64 = serializers.SerializerMethodField()
    download_path = serializers.SerializerMethodField()
    reprints = ReceiptReprintSerializer(many=True, read_only=True)
    reprint_count = serializers.SerializerMethodField()

    class Meta:
        model = Receipt
        fields = [
            "id",
            "booking_id",
            "booking_reference",
            "booking_date",
            "booking_status",
            "function_type_display",
            "hall_name",
            "customer_name",
            "customer_mobile",
            "total_amount",
            "amount_paid",
            "balance_amount",
            "payment_status",
            "receipt_number",
            "qr_verification_code",
            "verify_url",
            "qr_image_base64",
            "download_path",
            "issued_at",
            "reprint_count",
            "reprints",
            "created_at",
        ]

    def get_verify_url(self, obj) -> str:
        return build_qr_verify_url(str(obj.qr_verification_code))

    def get_qr_image_base64(self, obj) -> str:
        return generate_qr_base64_data_uri(build_qr_verify_url(str(obj.qr_verification_code)))

    def get_download_path(self, obj) -> str:
        return f"/receipts/{obj.booking_id}/download/"

    def get_reprint_count(self, obj) -> int:
        return obj.reprints.count()
