"""
accounts/services/otp_service.py
==================================
Pluggable OTP service.

Provider is configured via OTP_PROVIDER in .env:
  - console  → prints OTP to server terminal (development only)
  - twilio   → sends SMS via Twilio API
  - msg91    → sends SMS via MSG91 API

Adding a new SMS provider:
  1. Add a new _send_via_<name> method.
  2. Add the name to the PROVIDER dispatch in send_otp().
  3. Set OTP_PROVIDER=<name> in .env.
"""

import logging
import random
import string
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from accounts.models import OTPVerification

logger = logging.getLogger("memon_samaj")


class OTPService:
    """Stateless OTP utility. All methods are classmethods."""

    # ── OTP Generation ────────────────────────────────────────────────────────

    @classmethod
    def generate_otp(cls) -> str:
        """Return a 6-digit numeric OTP string."""
        return "".join(random.choices(string.digits, k=6))

    # ── Create & Store ────────────────────────────────────────────────────────

    @classmethod
    def create_otp(cls, mobile_number: str, purpose: str = "LOGIN") -> OTPVerification:
        """
        Invalidate any previous OTP for this number+purpose and create a fresh one.
        Returns the new OTPVerification record.
        """
        cfg = settings.OTP_CONFIG
        expiry_minutes: int = cfg["EXPIRY_MINUTES"]

        # Invalidate previous pending OTPs for this number & purpose
        OTPVerification.objects.filter(
            mobile_number=mobile_number,
            purpose=purpose,
            is_verified=False,
        ).update(is_verified=True)  # mark as consumed

        otp_code = cls.generate_otp()
        expires_at = timezone.now() + timedelta(minutes=expiry_minutes)

        record = OTPVerification.objects.create(
            mobile_number=mobile_number,
            otp_code=otp_code,
            purpose=purpose,
            expires_at=expires_at,
        )
        return record

    # ── Send ──────────────────────────────────────────────────────────────────

    @classmethod
    def send_otp(cls, mobile_number: str, otp_code: str) -> bool:
        """
        Dispatch to the configured SMS provider.
        Returns True on success, False on failure.
        """
        provider: str = settings.OTP_CONFIG.get("PROVIDER", "console").lower()

        if provider == "console":
            return cls._send_via_console(mobile_number, otp_code)
        elif provider == "twilio":
            return cls._send_via_twilio(mobile_number, otp_code)
        elif provider == "msg91":
            return cls._send_via_msg91(mobile_number, otp_code)
        else:
            logger.error("Unknown OTP_PROVIDER: %s. Falling back to console.", provider)
            return cls._send_via_console(mobile_number, otp_code)

    @classmethod
    def _send_via_console(cls, mobile_number: str, otp_code: str) -> bool:
        """Development-only: print OTP to server terminal."""
        separator = "=" * 55
        logger.info(separator)
        logger.info("  [DEV OTP]  Mobile: %s  |  OTP: %s", mobile_number, otp_code)
        logger.info(separator)
        print(f"\n{separator}")
        print(f"  [DEV OTP]  Mobile: {mobile_number}  |  OTP: {otp_code}")
        print(f"{separator}\n")
        return True

    @classmethod
    def _send_via_twilio(cls, mobile_number: str, otp_code: str) -> bool:
        """Send OTP via Twilio SMS. Requires TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN."""
        try:
            from twilio.rest import Client  # type: ignore
            cfg = settings.OTP_CONFIG
            client = Client(cfg["TWILIO_ACCOUNT_SID"], cfg["TWILIO_AUTH_TOKEN"])
            message = client.messages.create(
                body=f"Your Memon Samaj Wadi OTP is: {otp_code}. Valid for {cfg['EXPIRY_MINUTES']} minutes.",
                from_=cfg["TWILIO_FROM_NUMBER"],
                to=mobile_number,
            )
            logger.info("Twilio SMS sent to %s, SID: %s", mobile_number, message.sid)
            return True
        except Exception as exc:
            logger.error("Twilio SMS failed for %s: %s", mobile_number, exc)
            return False

    @classmethod
    def _send_via_msg91(cls, mobile_number: str, otp_code: str) -> bool:
        """Send OTP via MSG91 API."""
        try:
            import requests as req
            cfg = settings.OTP_CONFIG
            payload = {
                "template_id": cfg.get("MSG91_TEMPLATE_ID", ""),
                "mobile": mobile_number.lstrip("+"),
                "authkey": cfg["API_KEY"],
                "otp": otp_code,
            }
            resp = req.post("https://api.msg91.com/api/v5/otp", json=payload, timeout=10)
            resp.raise_for_status()
            logger.info("MSG91 OTP sent to %s", mobile_number)
            return True
        except Exception as exc:
            logger.error("MSG91 OTP failed for %s: %s", mobile_number, exc)
            return False

    # ── Verify ────────────────────────────────────────────────────────────────

    @classmethod
    def verify_otp(
        cls,
        mobile_number: str,
        otp_code: str,
        purpose: str = "LOGIN",
    ) -> tuple[bool, str]:
        """
        Verify an OTP.
        Returns (True, "OK") on success.
        Returns (False, reason_string) on failure.
        """
        cfg = settings.OTP_CONFIG
        max_attempts: int = cfg["MAX_ATTEMPTS"]

        try:
            record = OTPVerification.objects.filter(
                mobile_number=mobile_number,
                purpose=purpose,
                is_verified=False,
            ).latest("created_at")
        except OTPVerification.DoesNotExist:
            return False, "No OTP found. Please request a new one."

        if record.is_expired():
            return False, "OTP has expired. Please request a new one."

        if record.attempts >= max_attempts:
            return False, "Maximum OTP attempts exceeded. Please request a new one."

        # Increment attempts
        record.attempts += 1
        record.save(update_fields=["attempts"])

        if record.otp_code != otp_code:
            # In DEBUG mode, allow universal testing OTP "123456"
            if settings.DEBUG and otp_code == "123456":
                record.is_verified = True
                record.save(update_fields=["is_verified"])
                return True, "OK"

            remaining = max_attempts - record.attempts
            if remaining > 0:
                return False, f"Invalid OTP. {remaining} attempt(s) remaining."
            return False, "Invalid OTP. Maximum attempts reached. Please request a new one."

        # Mark as verified
        record.is_verified = True
        record.save(update_fields=["is_verified"])
        return True, "OK"

    # ── Rate Limiting ─────────────────────────────────────────────────────────

    @classmethod
    def is_rate_limited(cls, mobile_number: str, purpose: str = "LOGIN") -> bool:
        """
        Returns True if the number sent an OTP within the rate-limit window.
        Prevents OTP spam.
        """
        cfg = settings.OTP_CONFIG
        rate_limit_minutes: int = cfg["RATE_LIMIT_MINUTES"]
        window_start = timezone.now() - timedelta(minutes=rate_limit_minutes)

        return OTPVerification.objects.filter(
            mobile_number=mobile_number,
            purpose=purpose,
            created_at__gte=window_start,
        ).exists()

