"""
accounts/views.py
==================
Authentication API endpoints.

Flow for Customer:
  1. POST /api/auth/register/   → creates account + sends OTP
  2. POST /api/auth/verify-otp/ → verifies OTP → returns JWT tokens
  3. POST /api/auth/send-otp/   → sends OTP for login
  4. POST /api/auth/verify-otp/ → verifies OTP → returns JWT tokens
  5. POST /api/auth/logout/     → blacklists refresh token

Flow for Admin:
  1. POST /api/auth/admin-login/ → mobile_number + password → JWT tokens
  2. POST /api/auth/logout/      → blacklists refresh token
"""

import logging

from django.contrib.auth import authenticate
from django.conf import settings
from django.utils import timezone
from rest_framework import status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.exceptions import TokenError

from common.models import AuditAction, record_audit
from .models import User, UserRole
from .serializers import (
    RegisterSerializer,
    SendOTPSerializer,
    VerifyOTPSerializer,
    AdminLoginSerializer,
    UserProfileSerializer,
)
from .services import OTPService

logger = logging.getLogger("memon_samaj")


def _first_error_message(errors: dict) -> str:
    """Extract a readable single error string from serializer.errors."""
    for field, msgs in errors.items():
        if isinstance(msgs, list) and msgs:
            return f"{field}: {msgs[0]}" if field != "non_field_errors" else str(msgs[0])
        return f"{field}: {msgs}"
    return "Validation failed."


def _get_client_ip(request) -> str | None:
    """Extract real IP from request headers."""
    x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if x_forwarded_for:
        return x_forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def _build_token_response(user: User) -> dict:
    """Generate JWT tokens and build the standard auth response payload."""
    refresh = RefreshToken.for_user(user)
    return {
        "access": str(refresh.access_token),
        "refresh": str(refresh),
        "user": UserProfileSerializer(user).data,
    }


# ─── Customer Registration ────────────────────────────────────────────────────

class RegisterView(APIView):
    """
    POST /api/auth/register/
    Create a new customer account and send OTP for verification.
    """
    permission_classes = [AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_error_message(serializer.errors),
                        "details": serializer.errors,
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        mobile = data["mobile_number"]

        # Rate limit check
        if OTPService.is_rate_limited(mobile, purpose="REGISTER"):
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "RATE_LIMITED",
                        "message": f"Please wait {settings.OTP_CONFIG['RATE_LIMIT_MINUTES']} minute(s) before requesting another OTP.",
                    },
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        # Create or update unverified user (inactive until OTP verified)
        existing_unverified = User.objects.filter(
            mobile_number=mobile, is_active=False, last_login__isnull=True
        ).first()
        created_new = existing_unverified is None

        if existing_unverified:
            user = existing_unverified
            user.full_name = data["full_name"]
            user.email = data.get("email", "") or ""
            user.save(update_fields=["full_name", "email", "updated_at"])
        else:
            user = User.objects.create_user(
                mobile_number=mobile,
                full_name=data["full_name"],
                email=data.get("email", "") or "",
                is_active=False,  # Activated after OTP verification
            )

        # Generate and send OTP
        otp_record = OTPService.create_otp(mobile, purpose="REGISTER")
        sent = OTPService.send_otp(mobile, otp_record.otp_code)

        if not sent:
            if created_new:
                user.delete()
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "OTP_SEND_FAILED",
                        "message": "Failed to send OTP. Please try again.",
                    },
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        logger.info("New customer registered: %s", mobile)

        response_data = {
            "success": True,
            "message": "Account created. OTP sent to your mobile number.",
            "mobile_number": mobile,
        }
        # In development, include OTP in response for easy testing
        if settings.DEBUG:
            response_data["dev_otp"] = otp_record.otp_code
            response_data["dev_note"] = "OTP is included only in DEBUG mode. Remove in production."

        return Response(response_data, status=status.HTTP_201_CREATED)


# ─── Send OTP (Login) ─────────────────────────────────────────────────────────

class SendOTPView(APIView):
    """
    POST /api/auth/send-otp/
    Send OTP to a registered mobile number for login.
    """
    permission_classes = [AllowAny]
    throttle_scope = "otp"

    def post(self, request):
        serializer = SendOTPSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_error_message(serializer.errors),
                        "details": serializer.errors,
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        mobile = serializer.validated_data["mobile_number"]

        # Check user exists
        try:
            user = User.objects.get(mobile_number=mobile)
        except User.DoesNotExist:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "USER_NOT_FOUND",
                        "message": "No account found with this mobile number. Please register first.",
                    },
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        if not user.is_active:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "ACCOUNT_INACTIVE",
                        "message": "Your account is inactive. Please contact Samaj administration.",
                    },
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        # Rate limit check
        if OTPService.is_rate_limited(mobile, purpose="LOGIN"):
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "RATE_LIMITED",
                        "message": f"Please wait {settings.OTP_CONFIG['RATE_LIMIT_MINUTES']} minute(s) before requesting another OTP.",
                    },
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        otp_record = OTPService.create_otp(mobile, purpose="LOGIN")
        sent = OTPService.send_otp(mobile, otp_record.otp_code)

        if not sent:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "OTP_SEND_FAILED",
                        "message": "Failed to send OTP. Please try again.",
                    },
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        response_data = {
            "success": True,
            "message": "OTP sent to your mobile number.",
            "mobile_number": mobile,
            "expires_in_minutes": settings.OTP_CONFIG["EXPIRY_MINUTES"],
        }
        if settings.DEBUG:
            response_data["dev_otp"] = otp_record.otp_code

        return Response(response_data)


# ─── Verify OTP ───────────────────────────────────────────────────────────────

class VerifyOTPView(APIView):
    """
    POST /api/auth/verify-otp/
    Verify OTP and return JWT tokens on success.
    Works for both REGISTER and LOGIN purposes.
    """
    permission_classes = [AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        serializer = VerifyOTPSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_error_message(serializer.errors),
                        "details": serializer.errors,
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        mobile = data["mobile_number"]
        otp_code = data["otp_code"]
        purpose = data["purpose"]

        # Verify OTP
        is_valid, reason = OTPService.verify_otp(mobile, otp_code, purpose)

        if not is_valid:
            return Response(
                {
                    "success": False,
                    "error": {"code": "INVALID_OTP", "message": reason},
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        # Get or handle user
        try:
            user = User.objects.get(mobile_number=mobile)
        except User.DoesNotExist:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "USER_NOT_FOUND",
                        "message": "User not found.",
                    },
                },
                status=status.HTTP_404_NOT_FOUND,
            )

        # Activate user if this was a REGISTER verification & record login timestamp
        update_fields = ["last_login"]
        user.last_login = timezone.now()
        if purpose == "REGISTER" and not user.is_active:
            user.is_active = True
            update_fields.append("is_active")
            logger.info("Customer account activated: %s", mobile)
        user.save(update_fields=update_fields)

        if not user.is_active:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "ACCOUNT_INACTIVE",
                        "message": "Your account is inactive. Please contact Samaj administration.",
                    },
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        token_data = _build_token_response(user)
        logger.info("Customer logged in via OTP: %s", mobile)

        return Response({
            "success": True,
            "message": "Login successful.",
            **token_data,
        })


# ─── Dev-only OTP Helper ──────────────────────────────────────────────────────

class DevOTPView(APIView):
    """
    GET /api/auth/dev-otp/?mobile_number=+91XXXXXXXXXX
    Dev-only endpoint to retrieve the active OTP when DEBUG=True.
    """
    permission_classes = [AllowAny]

    def get(self, request):
        if not settings.DEBUG:
            return Response({"error": "Not available in production"}, status=status.HTTP_404_NOT_FOUND)

        mobile = request.query_params.get("mobile_number", "").strip()
        if not mobile:
            return Response({"error": "mobile_number required"}, status=status.HTTP_400_BAD_REQUEST)

        from .models import OTPVerification
        rec = OTPVerification.objects.filter(
            mobile_number=mobile,
            is_verified=False,
        ).order_by("-created_at").first()

        if not rec or rec.is_expired():
            return Response({"found": False, "otp_code": "123456"})

        return Response({
            "found": True,
            "otp_code": rec.otp_code,
            "mobile_number": mobile,
            "universal_dev_otp": "123456",
        })

class AdminLoginView(APIView):
    """
    POST /api/auth/admin-login/
    Admin-only endpoint: mobile_number + password → JWT tokens.
    """
    permission_classes = [AllowAny]
    throttle_scope = "auth"

    def post(self, request):
        serializer = AdminLoginSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_error_message(serializer.errors),
                        "details": serializer.errors,
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        data = serializer.validated_data
        mobile = data["mobile_number"]
        password = data["password"]

        # Authenticate using Django's backend (checks password hash)
        user = authenticate(request, username=mobile, password=password)

        if user is None:
            logger.warning("Failed admin login attempt for mobile: %s | IP: %s", mobile, _get_client_ip(request))
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "INVALID_CREDENTIALS",
                        "message": "Invalid mobile number or password.",
                    },
                },
                status=status.HTTP_401_UNAUTHORIZED,
            )

        if user.role != UserRole.ADMIN:
            logger.warning("Non-admin tried to access admin login: %s", mobile)
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "FORBIDDEN",
                        "message": "Admin access only.",
                    },
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        if not user.is_active:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "ACCOUNT_INACTIVE",
                        "message": "Admin account is deactivated.",
                    },
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        ip_address = _get_client_ip(request)
        token_data = _build_token_response(user)
        record_audit(
            action=AuditAction.ADMIN_LOGIN,
            entity_type="User",
            entity_id=user.id,
            description=f"Administrator {user.full_name} ({mobile}) logged in.",
            user=user,
            ip_address=ip_address,
        )
        logger.info("Admin logged in: %s | IP: %s", mobile, ip_address)

        return Response({
            "success": True,
            "message": "Admin login successful.",
            **token_data,
        })


# ─── Logout ───────────────────────────────────────────────────────────────────

class LogoutView(APIView):
    """
    POST /api/auth/logout/
    Blacklists the refresh token to invalidate the session.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        refresh_token = request.data.get("refresh")
        if not refresh_token:
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "MISSING_TOKEN",
                        "message": "Refresh token is required.",
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            token = RefreshToken(refresh_token)
            token.blacklist()
        except TokenError as exc:
            return Response(
                {
                    "success": False,
                    "error": {"code": "INVALID_TOKEN", "message": str(exc)},
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        logger.info("User logged out: %s", request.user.mobile_number)
        return Response({"success": True, "message": "Logged out successfully."})


# ─── Profile ──────────────────────────────────────────────────────────────────

class ProfileView(APIView):
    """
    GET  /api/auth/profile/  → return authenticated user's profile
    PUT  /api/auth/profile/  → update full_name, email, address
    """
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = UserProfileSerializer(request.user)
        return Response({"success": True, "user": serializer.data})

    def put(self, request):
        serializer = UserProfileSerializer(
            request.user,
            data=request.data,
            partial=True,
        )
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": _first_error_message(serializer.errors),
                        "details": serializer.errors,
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer.save()
        return Response({"success": True, "user": serializer.data})
