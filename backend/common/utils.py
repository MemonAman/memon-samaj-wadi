"""
common/utils.py
===============
Shared request and validation helpers used across backend apps.
"""


def get_client_ip(request) -> str | None:
    """Extract client IP address respecting X-Forwarded-For."""
    x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if x_forwarded_for:
        return x_forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def first_serializer_error(errors: dict, fallback: str = "Validation failed.") -> str:
    """Extract a readable single error message from DRF serializer.errors."""
    for field, msgs in errors.items():
        if isinstance(msgs, list) and msgs:
            return f"{field}: {msgs[0]}" if field != "non_field_errors" else str(msgs[0])
        return f"{field}: {msgs}"
    return fallback
