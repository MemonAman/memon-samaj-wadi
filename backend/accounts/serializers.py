"""
accounts/serializers.py
========================
Request validation and response serialization for all authentication endpoints.
"""

import re
from rest_framework import serializers
from .models import User


MOBILE_REGEX = re.compile(r"^\+91[6-9]\d{9}$")


def validate_indian_mobile(value: str) -> str:
    """Accepts +91XXXXXXXXXX (10-digit Indian mobile after +91)."""
    cleaned = value.strip()
    if not MOBILE_REGEX.match(cleaned):
        raise serializers.ValidationError(
            "Enter a valid Indian mobile number in the format +91XXXXXXXXXX "
            "(10 digits starting with 6–9)."
        )
    return cleaned


# ─── Registration ─────────────────────────────────────────────────────────────

class RegisterSerializer(serializers.Serializer):
    full_name = serializers.CharField(
        min_length=2,
        max_length=150,
        error_messages={
            "min_length": "Full name must be at least 2 characters.",
            "blank": "Full name is required.",
        },
    )
    mobile_number = serializers.CharField()
    email = serializers.EmailField(required=False, allow_blank=True)

    def validate_full_name(self, value):
        return value.strip()

    def validate_mobile_number(self, value):
        return validate_indian_mobile(value)

    def validate(self, attrs):
        mobile = attrs["mobile_number"]
        existing = User.objects.filter(mobile_number=mobile).first()
        if existing:
            if existing.is_active or existing.last_login is not None:
                raise serializers.ValidationError({
                    "mobile_number": "An account with this mobile number already exists. Please login."
                })
        return attrs


# ─── OTP Request ──────────────────────────────────────────────────────────────

class SendOTPSerializer(serializers.Serializer):
    mobile_number = serializers.CharField()

    def validate_mobile_number(self, value):
        return validate_indian_mobile(value)


# ─── OTP Verification ─────────────────────────────────────────────────────────

class VerifyOTPSerializer(serializers.Serializer):
    PURPOSES = [("LOGIN", "Login"), ("REGISTER", "Register")]

    mobile_number = serializers.CharField()
    otp_code = serializers.CharField(
        min_length=6,
        max_length=6,
        error_messages={
            "min_length": "OTP must be exactly 6 digits.",
            "max_length": "OTP must be exactly 6 digits.",
        },
    )
    purpose = serializers.ChoiceField(choices=PURPOSES, default="LOGIN")

    def validate_mobile_number(self, value):
        return validate_indian_mobile(value)

    def validate_otp_code(self, value):
        if not value.isdigit():
            raise serializers.ValidationError("OTP must contain only digits.")
        return value


# ─── Admin Login ──────────────────────────────────────────────────────────────

class AdminLoginSerializer(serializers.Serializer):
    mobile_number = serializers.CharField()
    password = serializers.CharField(write_only=True)

    def validate_mobile_number(self, value):
        return value.strip()


# ─── User Profile ─────────────────────────────────────────────────────────────

class UserProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = [
            "id", "full_name", "mobile_number", "email",
            "address", "role", "is_active", "created_at",
        ]
        read_only_fields = ["id", "mobile_number", "role", "is_active", "created_at"]

    def validate_full_name(self, value):
        return value.strip()


# ─── Auth Token Response ───────────────────────────────────────────────────────

class AuthTokenResponseSerializer(serializers.Serializer):
    """Shape of a successful authentication response."""
    access = serializers.CharField()
    refresh = serializers.CharField()
    user = UserProfileSerializer()

