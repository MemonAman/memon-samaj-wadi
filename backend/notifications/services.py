"""
notifications/services.py
=========================
Shared notification helpers:
- Creates in-app Notification records safely without breaking caller transactions.
- Registers/deactivates mobile Expo Push Tokens.
- Dispatches push notifications via Expo Push API asynchronously when configured.
"""

import json
import logging
import sys
import threading
import urllib.request

from django.conf import settings
from django.db import transaction

from .models import DevicePushToken, Notification, NotificationType

logger = logging.getLogger("memon_samaj")

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def register_push_token(user, token: str, platform: str = "android") -> DevicePushToken:
    """Register or re-assign an Expo push token for the authenticated user."""
    cleaned_token = token.strip()
    cleaned_platform = (platform or "android").strip().lower()[:20]
    obj, _ = DevicePushToken.objects.update_or_create(
        token=cleaned_token,
        defaults={
            "user": user,
            "platform": cleaned_platform,
            "is_active": True,
        },
    )
    return obj


def deactivate_push_token(user, token: str | None = None) -> int:
    """Deactivate a specific token (or all tokens) for the user on logout."""
    qs = DevicePushToken.objects.filter(user=user, is_active=True)
    if token:
        qs = qs.filter(token=token.strip())
    return qs.update(is_active=False)


def _post_expo_push(messages: list[dict]) -> None:
    """Send batch push messages to Expo Push Service in a background thread."""
    try:
        payload = json.dumps(messages).encode("utf-8")
        req = urllib.request.Request(
            EXPO_PUSH_URL,
            data=payload,
            headers={
                "Accept": "application/json",
                "Accept-Encoding": "gzip, deflate",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            body = json.loads(resp.read().decode("utf-8") or "{}")
            tickets = body.get("data") or []
            for msg, ticket in zip(messages, tickets):
                if (
                    isinstance(ticket, dict)
                    and ticket.get("status") == "error"
                    and (ticket.get("details") or {}).get("error") == "DeviceNotRegistered"
                ):
                    DevicePushToken.objects.filter(token=msg["to"]).update(is_active=False)
    except Exception as exc:  # noqa: BLE001
        logger.debug("Expo push dispatch skipped/failed: %s", exc)


def _should_send_remote_push() -> bool:
    if not getattr(settings, "ENABLE_EXPO_PUSH", True):
        return False
    # Never perform external HTTP push calls during automated Django test runs
    if "test" in sys.argv:
        return False
    return True


def notify_user(
    user,
    booking=None,
    notification_type: str = NotificationType.GENERAL,
    title: str = "",
    message: str = "",
) -> Notification | None:
    """
    Create an in-app Notification and trigger Expo push delivery for active tokens.
    Failures are logged and never roll back the caller's business transaction.
    """
    try:
        notification = Notification.objects.create(
            user=user,
            booking=booking,
            notification_type=notification_type,
            title=title,
            message=message,
        )
    except Exception as exc:  # noqa: BLE001
        ref = booking.booking_reference if booking else "N/A"
        logger.error("Failed to create notification for booking %s: %s", ref, exc)
        return None

    try:
        tokens = list(
            DevicePushToken.objects.filter(user=user, is_active=True).values_list("token", flat=True)
        )
        expo_tokens = [
            t for t in tokens
            if t.startswith("ExponentPushToken[") or t.startswith("ExpoPushToken[")
        ]
        if expo_tokens and _should_send_remote_push():
            payload = [
                {
                    "to": tok,
                    "sound": "default",
                    "title": title,
                    "body": message,
                    "data": {
                        "notification_id": notification.id,
                        "booking_id": booking.id if booking else None,
                        "booking_reference": booking.booking_reference if booking else None,
                        "notification_type": notification_type,
                    },
                }
                for tok in expo_tokens
            ]
            transaction.on_commit(
                lambda: threading.Thread(target=_post_expo_push, args=(payload,), daemon=True).start()
            )
    except Exception as exc:  # noqa: BLE001
        logger.debug("Push token enqueue failed: %s", exc)

    return notification
