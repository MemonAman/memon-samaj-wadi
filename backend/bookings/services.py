"""
bookings/services.py
====================
Business logic and concurrency-safe calendar/booking helpers for Memon Samaj Wadi.
All date calculations strictly use the Samaj's configured local timezone (Asia/Kolkata).
"""

import calendar
import logging
from datetime import date, timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from common.models import AuditAction, record_audit
from notifications.models import Notification, NotificationType
from .models import (
    ACTIVE_STATUSES,
    BlockedDate,
    Booking,
    BookingStatus,
    Hall,
)

logger = logging.getLogger("memon_samaj")


class BookingServiceError(Exception):
    """Domain error raised by booking operations with HTTP status & error code."""

    def __init__(self, code: str, message: str, status_code: int = 400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def get_samaj_tz() -> ZoneInfo:
    """Return the Samaj's configured ZoneInfo (default Asia/Kolkata)."""
    tz_name = settings.APP_CONFIG.get("TIMEZONE", "Asia/Kolkata")
    return ZoneInfo(tz_name)


def get_today_ist() -> date:
    """Return today's calendar date in the Samaj's local timezone (Asia/Kolkata)."""
    return timezone.now().astimezone(get_samaj_tz()).date()


def get_active_hall() -> Hall | None:
    """Return the primary active hall (first active hall in v1)."""
    return Hall.objects.filter(is_active=True).prefetch_related("images").order_by("id").first()


def _create_notification(
    user,
    booking: Booking,
    notification_type: str,
    title: str,
    message: str,
) -> None:
    """Create an in-app notification safely without failing the main transaction."""
    try:
        Notification.objects.create(
            user=user,
            booking=booking,
            notification_type=notification_type,
            title=title,
            message=message,
        )
    except Exception as exc:  # noqa: BLE001
        logger.error("Failed to create notification for booking %s: %s", booking.booking_reference, exc)


def expire_stale_pending_bookings(hall: Hall | None = None) -> int:
    """
    Expire any PENDING bookings whose pending_expires_at has passed.
    Runs atomically with row locking so expired dates are released immediately.
    Returns the number of bookings expired.
    """
    now = timezone.now()
    qs = Booking.objects.select_for_update(skip_locked=True).filter(
        status=BookingStatus.PENDING,
        pending_expires_at__isnull=False,
        pending_expires_at__lte=now,
    )
    if hall is not None:
        qs = qs.filter(hall=hall)

    expired_count = 0
    with transaction.atomic():
        stale_bookings = list(qs.select_related("user"))
        for booking in stale_bookings:
            booking.status = BookingStatus.EXPIRED
            booking.save(update_fields=["status", "updated_at"])
            record_audit(
                action=AuditAction.BOOKING_EXPIRED,
                entity_type="Booking",
                entity_id=booking.booking_reference,
                description=(
                    f"Pending booking {booking.booking_reference} for {booking.booking_date} "
                    f"automatically expired (deadline {booking.pending_expires_at})."
                ),
                user=None,
                changes={"previous_status": BookingStatus.PENDING, "new_status": BookingStatus.EXPIRED},
            )
            _create_notification(
                user=booking.user,
                booking=booking,
                notification_type=NotificationType.BOOKING_EXPIRING,
                title="Booking Request Expired",
                message=(
                    f"Your booking request {booking.booking_reference} for "
                    f"{booking.booking_date} expired without admin confirmation, "
                    "and the date has been released."
                ),
            )
            expired_count += 1

    if expired_count:
        logger.info("Expired %d stale pending booking(s).", expired_count)
    return expired_count


def parse_month_param(month_str: str | None) -> tuple[int, int]:
    """
    Parse 'YYYY-MM' query param. Defaults to current year/month in Asia/Kolkata.
    Raises ValueError on malformed input.
    """
    if not month_str:
        today = get_today_ist()
        return today.year, today.month

    parts = month_str.strip().split("-")
    if len(parts) != 2:
        raise ValueError("Invalid month format. Use YYYY-MM (e.g. 2026-12).")

    year = int(parts[0])
    month = int(parts[1])
    if year < 2000 or year > 2100 or month < 1 or month > 12:
        raise ValueError("Month must be between 01 and 12 and year between 2000 and 2100.")
    return year, month


def get_month_date_range(year: int, month: int) -> tuple[date, date, int]:
    """Return (first_day, last_day, num_days) for the given year & month."""
    _, num_days = calendar.monthrange(year, month)
    first_day = date(year, month, 1)
    last_day = date(year, month, num_days)
    return first_day, last_day, num_days


def build_customer_availability(hall: Hall, year: int, month: int) -> dict:
    """
    Compute day-by-day availability for customers.
    Never exposes private customer PII on the public/customer calendar.
    """
    expire_stale_pending_bookings(hall=hall)

    today = get_today_ist()
    first_day, last_day, num_days = get_month_date_range(year, month)

    active_bookings = Booking.objects.filter(
        hall=hall,
        booking_date__range=(first_day, last_day),
        status__in=ACTIVE_STATUSES,
    ).only("id", "booking_date", "status", "pending_expires_at")

    booking_by_date = {b.booking_date: b for b in active_bookings}

    blocked_records = BlockedDate.objects.filter(
        hall=hall,
        blocked_date__range=(first_day, last_day),
        is_active=True,
    ).only("id", "blocked_date", "reason")

    blocked_by_date = {bd.blocked_date: bd for bd in blocked_records}

    days = []
    summary = {"available": 0, "pending": 0, "confirmed": 0, "blocked": 0, "past": 0}

    for day_num in range(1, num_days + 1):
        current = date(year, month, day_num)
        weekday = current.strftime("%a")

        if current < today:
            day_status = "PAST"
            summary["past"] += 1
            reason = "Past date"
            is_selectable = False
        elif current in blocked_by_date:
            day_status = "BLOCKED"
            summary["blocked"] += 1
            reason = "Unavailable (Disabled by Samaj administration)"
            is_selectable = False
        elif current in booking_by_date:
            booking = booking_by_date[current]
            if booking.status in (BookingStatus.CONFIRMED, BookingStatus.APPROVED):
                day_status = "CONFIRMED"
                summary["confirmed"] += 1
                reason = "Booked / Unavailable"
            else:
                day_status = "PENDING"
                summary["pending"] += 1
                reason = "Pending approval (Temporarily held)"
            is_selectable = False
        else:
            day_status = "AVAILABLE"
            summary["available"] += 1
            reason = "Available for booking"
            is_selectable = True

        days.append({
            "date": current.isoformat(),
            "day": day_num,
            "weekday": weekday,
            "status": day_status,
            "is_selectable": is_selectable,
            "label": reason,
        })

    return {
        "month": f"{year:04d}-{month:02d}",
        "year": year,
        "month_number": month,
        "month_name": first_day.strftime("%B %Y"),
        "timezone": settings.APP_CONFIG.get("TIMEZONE", "Asia/Kolkata"),
        "today": today.isoformat(),
        "hall": {
            "id": hall.id,
            "name": hall.name,
            "booking_price": str(hall.booking_price),
            "advance_amount": str(hall.advance_amount),
            "pending_expiry_hours": hall.pending_expiry_hours,
        },
        "summary": summary,
        "days": days,
    }


def build_admin_calendar(hall: Hall, year: int, month: int) -> dict:
    """
    Compute rich day-by-day calendar for the Admin Dashboard.
    Includes active bookings (with customer details), cancelled/rejected history,
    and manually blocked dates with block IDs for quick unblock.
    """
    expire_stale_pending_bookings(hall=hall)

    today = get_today_ist()
    first_day, last_day, num_days = get_month_date_range(year, month)

    month_bookings = (
        Booking.objects.filter(
            hall=hall,
            booking_date__range=(first_day, last_day),
        )
        .select_related("user")
        .order_by("booking_date", "-created_at")
    )

    active_by_date = {}
    cancelled_by_date: dict[date, list] = {}

    for b in month_bookings:
        if b.status in ACTIVE_STATUSES:
            active_by_date[b.booking_date] = b
        else:
            cancelled_by_date.setdefault(b.booking_date, []).append({
                "id": b.id,
                "booking_reference": b.booking_reference,
                "status": b.status,
                "customer_name": b.user.full_name,
                "customer_mobile": b.user.mobile_number,
                "function_type": b.get_function_type_display(),
            })

    blocked_records = (
        BlockedDate.objects.filter(
            hall=hall,
            blocked_date__range=(first_day, last_day),
            is_active=True,
        )
        .select_related("blocked_by")
    )
    blocked_by_date = {bd.blocked_date: bd for bd in blocked_records}

    days = []
    summary = {
        "available": 0,
        "pending": 0,
        "approved": 0,
        "confirmed": 0,
        "blocked": 0,
        "past": 0,
        "cancelled_dates": 0,
    }

    for day_num in range(1, num_days + 1):
        current = date(year, month, day_num)
        weekday = current.strftime("%a")
        cancelled_list = cancelled_by_date.get(current, [])
        if cancelled_list:
            summary["cancelled_dates"] += 1

        booking_info = None
        blocked_info = None

        if current in blocked_by_date:
            bd = blocked_by_date[current]
            day_status = "BLOCKED"
            summary["blocked"] += 1
            blocked_info = {
                "id": bd.id,
                "reason": bd.reason,
                "blocked_by": bd.blocked_by.full_name if bd.blocked_by else "Admin",
                "created_at": bd.created_at.isoformat(),
            }
        elif current in active_by_date:
            b = active_by_date[current]
            day_status = b.status
            if b.status == BookingStatus.PENDING:
                summary["pending"] += 1
            elif b.status == BookingStatus.APPROVED:
                summary["approved"] += 1
            elif b.status == BookingStatus.CONFIRMED:
                summary["confirmed"] += 1

            booking_info = {
                "id": b.id,
                "booking_reference": b.booking_reference,
                "status": b.status,
                "status_display": b.get_status_display(),
                "customer_name": b.user.full_name,
                "customer_mobile": b.user.mobile_number,
                "function_type": b.get_function_type_display(),
                "pending_expires_at": b.pending_expires_at.isoformat() if b.pending_expires_at else None,
            }
        elif current < today:
            day_status = "PAST"
            summary["past"] += 1
        else:
            day_status = "AVAILABLE"
            summary["available"] += 1

        days.append({
            "date": current.isoformat(),
            "day": day_num,
            "weekday": weekday,
            "is_past": current < today,
            "status": day_status,
            "booking": booking_info,
            "blocked": blocked_info,
            "cancelled_history": cancelled_list,
        })

    return {
        "month": f"{year:04d}-{month:02d}",
        "year": year,
        "month_number": month,
        "month_name": first_day.strftime("%B %Y"),
        "timezone": settings.APP_CONFIG.get("TIMEZONE", "Asia/Kolkata"),
        "today": today.isoformat(),
        "hall": {
            "id": hall.id,
            "name": hall.name,
        },
        "summary": summary,
        "days": days,
    }


# ─── Phase 5: Booking Lifecycle Services ─────────────────────────────────────

def _generate_booking_reference(target_year: int) -> str:
    """
    Generate unique sequential booking reference: MSW-YYYY-NNNN.
    Must be called inside an atomic transaction holding the Hall lock.
    """
    prefix = f"MSW-{target_year}-"
    last_ref = (
        Booking.objects.filter(booking_reference__startswith=prefix)
        .order_by("-booking_reference")
        .values_list("booking_reference", flat=True)
        .first()
    )
    next_seq = 1
    if last_ref:
        try:
            next_seq = int(last_ref.split("-")[-1]) + 1
        except (ValueError, IndexError):
            next_seq = Booking.objects.filter(booking_reference__startswith=prefix).count() + 1

    return f"{prefix}{next_seq:04d}"


def create_booking_request(
    *,
    user,
    hall: Hall,
    booking_date: date,
    function_type: str,
    function_description: str = "",
    customer_address: str = "",
    ip_address: str | None = None,
) -> Booking:
    """
    Atomically validate availability and create a PENDING booking request.

    Concurrency protection:
      1. Locks the Hall row with select_for_update() inside transaction.atomic().
      2. Expires stale pending requests before checking conflicts.
      3. Enforces PostgreSQL UniqueConstraint (unique_active_hall_booking_date).
    """
    today = get_today_ist()
    if booking_date < today:
        raise BookingServiceError(
            "PAST_DATE",
            "Cannot book a past calendar date.",
            status_code=400,
        )

    try:
        with transaction.atomic():
            # Lock the hall row to serialize concurrent booking requests safely
            locked_hall = Hall.objects.select_for_update().get(pk=hall.pk)

            if not locked_hall.is_active:
                raise BookingServiceError(
                    "HALL_INACTIVE",
                    "This hall is currently closed for bookings.",
                    status_code=400,
                )

            expire_stale_pending_bookings(hall=locked_hall)

            if BlockedDate.objects.filter(
                hall=locked_hall,
                blocked_date=booking_date,
                is_active=True,
            ).exists():
                raise BookingServiceError(
                    "DATE_BLOCKED",
                    f"{booking_date} is unavailable (blocked by Samaj administration).",
                    status_code=409,
                )

            existing = (
                Booking.objects.select_for_update()
                .filter(
                    hall=locked_hall,
                    booking_date=booking_date,
                    status__in=ACTIVE_STATUSES,
                )
                .first()
            )
            if existing:
                if existing.status == BookingStatus.PENDING:
                    msg = (
                        f"{booking_date} is temporarily held by another pending request "
                        "awaiting admin approval."
                    )
                else:
                    msg = f"{booking_date} is already booked and unavailable."
                raise BookingServiceError("DATE_UNAVAILABLE", msg, status_code=409)

            expiry_hours = locked_hall.pending_expiry_hours or settings.APP_CONFIG.get(
                "PENDING_EXPIRY_HOURS", 24
            )
            pending_expires_at = timezone.now() + timedelta(hours=expiry_hours)
            reference = _generate_booking_reference(booking_date.year)

            booking = Booking.objects.create(
                booking_reference=reference,
                user=user,
                hall=locked_hall,
                booking_date=booking_date,
                function_type=function_type,
                function_description=function_description.strip(),
                customer_address=(customer_address or user.address or "").strip(),
                status=BookingStatus.PENDING,
                total_amount=locked_hall.booking_price,
                advance_amount_required=locked_hall.advance_amount,
                pending_expires_at=pending_expires_at,
            )

            record_audit(
                action=AuditAction.BOOKING_CREATED,
                entity_type="Booking",
                entity_id=booking.booking_reference,
                description=(
                    f"Customer {user.full_name} ({user.mobile_number}) submitted booking request "
                    f"{booking.booking_reference} for {booking_date} ({booking.get_function_type_display()})."
                ),
                user=user,
                ip_address=ip_address,
                changes={"status": BookingStatus.PENDING, "booking_date": booking_date.isoformat()},
            )

            _create_notification(
                user=user,
                booking=booking,
                notification_type=NotificationType.BOOKING_SUBMITTED,
                title="Booking Request Submitted",
                message=(
                    f"Request {booking.booking_reference} for {booking_date} has been submitted "
                    "and is pending Samaj administrator approval."
                ),
            )
            return booking

    except IntegrityError as exc:
        logger.warning("IntegrityError during concurrent booking for %s: %s", booking_date, exc)
        raise BookingServiceError(
            "DATE_UNAVAILABLE",
            f"{booking_date} was just reserved by another request. Please choose another date.",
            status_code=409,
        ) from exc


def approve_booking(
    *,
    booking_id: int,
    admin_user,
    admin_notes: str = "",
    ip_address: str | None = None,
) -> Booking:
    """Admin approves a PENDING booking request."""
    with transaction.atomic():
        try:
            booking = (
                Booking.objects.select_for_update()
                .select_related("user", "hall")
                .get(pk=booking_id)
            )
        except Booking.DoesNotExist as exc:
            raise BookingServiceError("BOOKING_NOT_FOUND", "Booking not found.", status_code=404) from exc

        if booking.is_pending_expired:
            booking.status = BookingStatus.EXPIRED
            booking.save(update_fields=["status", "updated_at"])
            record_audit(
                action=AuditAction.BOOKING_EXPIRED,
                entity_type="Booking",
                entity_id=booking.booking_reference,
                description=f"Pending booking {booking.booking_reference} expired before approval.",
                user=admin_user,
                ip_address=ip_address,
            )
            raise BookingServiceError(
                "BOOKING_EXPIRED",
                "This pending booking request has already expired and cannot be approved.",
                status_code=409,
            )

        if booking.status != BookingStatus.PENDING:
            raise BookingServiceError(
                "INVALID_STATUS_TRANSITION",
                f"Only PENDING bookings can be approved (current status: {booking.status}).",
                status_code=409,
            )

        now = timezone.now()
        booking.status = BookingStatus.APPROVED
        booking.approved_by = admin_user
        booking.approved_at = now
        if admin_notes.strip():
            booking.admin_notes = admin_notes.strip()
        booking.save(
            update_fields=["status", "approved_by", "approved_at", "admin_notes", "updated_at"]
        )

        record_audit(
            action=AuditAction.BOOKING_APPROVED,
            entity_type="Booking",
            entity_id=booking.booking_reference,
            description=(
                f"Admin {admin_user.full_name} approved booking {booking.booking_reference} "
                f"for {booking.booking_date}."
            ),
            user=admin_user,
            ip_address=ip_address,
            changes={"previous_status": BookingStatus.PENDING, "new_status": BookingStatus.APPROVED},
        )

        _create_notification(
            user=booking.user,
            booking=booking,
            notification_type=NotificationType.BOOKING_APPROVED,
            title="Booking Request Approved!",
            message=(
                f"Good news! Your booking {booking.booking_reference} for {booking.booking_date} "
                f"has been approved by Samaj administration. Complete payment of ₹{booking.advance_amount_required} "
                "to confirm your booking."
            ),
        )
        return booking


def reject_booking(
    *,
    booking_id: int,
    admin_user,
    rejection_reason: str,
    admin_notes: str = "",
    ip_address: str | None = None,
) -> Booking:
    """Admin rejects a PENDING or APPROVED booking, releasing the calendar date."""
    reason = rejection_reason.strip()
    if len(reason) < 3:
        raise BookingServiceError(
            "REASON_REQUIRED",
            "Please provide a rejection reason (at least 3 characters).",
            status_code=400,
        )

    with transaction.atomic():
        try:
            booking = (
                Booking.objects.select_for_update()
                .select_related("user", "hall")
                .get(pk=booking_id)
            )
        except Booking.DoesNotExist as exc:
            raise BookingServiceError("BOOKING_NOT_FOUND", "Booking not found.", status_code=404) from exc

        if booking.status not in (BookingStatus.PENDING, BookingStatus.APPROVED):
            raise BookingServiceError(
                "INVALID_STATUS_TRANSITION",
                f"Cannot reject a booking with status {booking.status}.",
                status_code=409,
            )

        prev_status = booking.status
        booking.status = BookingStatus.REJECTED
        booking.rejection_reason = reason
        booking.rejected_by = admin_user
        booking.rejected_at = timezone.now()
        if admin_notes.strip():
            booking.admin_notes = admin_notes.strip()
        booking.save(
            update_fields=[
                "status", "rejection_reason", "rejected_by",
                "rejected_at", "admin_notes", "updated_at",
            ]
        )

        record_audit(
            action=AuditAction.BOOKING_REJECTED,
            entity_type="Booking",
            entity_id=booking.booking_reference,
            description=(
                f"Admin {admin_user.full_name} rejected booking {booking.booking_reference}. "
                f"Reason: {reason}"
            ),
            user=admin_user,
            ip_address=ip_address,
            changes={"previous_status": prev_status, "new_status": BookingStatus.REJECTED, "reason": reason},
        )

        _create_notification(
            user=booking.user,
            booking=booking,
            notification_type=NotificationType.BOOKING_REJECTED,
            title="Booking Request Rejected",
            message=(
                f"Your booking request {booking.booking_reference} for {booking.booking_date} "
                f"was rejected. Reason: {reason}"
            ),
        )
        return booking


def cancel_booking(
    *,
    booking_id: int,
    actor,
    cancellation_reason: str = "",
    admin_notes: str = "",
    is_admin: bool = False,
    ip_address: str | None = None,
) -> Booking:
    """
    Cancel a booking and release the calendar date.
    - Admin can cancel PENDING, APPROVED, or CONFIRMED bookings (reason required).
    - Customer can cancel their own PENDING or APPROVED bookings.
    """
    reason = cancellation_reason.strip()
    if is_admin and len(reason) < 3:
        raise BookingServiceError(
            "REASON_REQUIRED",
            "Administrator cancellation requires a reason (at least 3 characters).",
            status_code=400,
        )

    with transaction.atomic():
        try:
            booking = (
                Booking.objects.select_for_update()
                .select_related("user", "hall")
                .get(pk=booking_id)
            )
        except Booking.DoesNotExist as exc:
            raise BookingServiceError("BOOKING_NOT_FOUND", "Booking not found.", status_code=404) from exc

        if not is_admin and booking.user_id != actor.id:
            raise BookingServiceError(
                "FORBIDDEN",
                "You can only cancel your own bookings.",
                status_code=403,
            )

        if not is_admin and booking.status == BookingStatus.CONFIRMED:
            raise BookingServiceError(
                "CONTACT_OFFICE",
                "Confirmed bookings cannot be cancelled directly from the app. Please contact the Samaj office.",
                status_code=409,
            )

        if booking.status not in ACTIVE_STATUSES:
            raise BookingServiceError(
                "INVALID_STATUS_TRANSITION",
                f"Booking is already {booking.get_status_display()}.",
                status_code=409,
            )

        prev_status = booking.status
        final_reason = reason or "Cancelled by customer"
        booking.status = BookingStatus.CANCELLED
        booking.cancellation_reason = final_reason
        booking.cancelled_by = actor
        booking.cancelled_at = timezone.now()
        if is_admin and admin_notes.strip():
            booking.admin_notes = admin_notes.strip()
        booking.save(
            update_fields=[
                "status", "cancellation_reason", "cancelled_by",
                "cancelled_at", "admin_notes", "updated_at",
            ]
        )

        record_audit(
            action=AuditAction.BOOKING_CANCELLED,
            entity_type="Booking",
            entity_id=booking.booking_reference,
            description=(
                f"{'Admin' if is_admin else 'Customer'} {actor.full_name} cancelled "
                f"booking {booking.booking_reference}. Reason: {final_reason}"
            ),
            user=actor,
            ip_address=ip_address,
            changes={"previous_status": prev_status, "new_status": BookingStatus.CANCELLED, "reason": final_reason},
        )

        _create_notification(
            user=booking.user,
            booking=booking,
            notification_type=NotificationType.BOOKING_CANCELLED,
            title="Booking Cancelled",
            message=(
                f"Booking {booking.booking_reference} for {booking.booking_date} has been cancelled. "
                f"Reason: {final_reason}"
            ),
        )
        return booking
