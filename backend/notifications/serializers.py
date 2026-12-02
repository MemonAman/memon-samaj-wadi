"""notifications/serializers.py"""

from rest_framework import serializers
from .models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    booking_reference = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = [
            "id",
            "booking",
            "booking_reference",
            "notification_type",
            "title",
            "message",
            "is_read",
            "created_at",
        ]

    def get_booking_reference(self, obj) -> str | None:
        return obj.booking.booking_reference if obj.booking else None
