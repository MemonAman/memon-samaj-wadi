"""
payments/services.py
====================
Payment business logic:
  - Razorpay order creation (via Razorpay Orders REST API)
  - Strict backend HMAC-SHA256 signature verification
  - Razorpay webhook signature verification & idempotent processing
  - Admin offline cash payment recording
  - Automatic APPROVED -> CONFIRMED transition when hall confirmation policy is met
"""

import base64
import hashlib
import hmac
import json
import logging
import urllib.error
import urllib.request
from datetime import date
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from bookings.models import Booking, BookingStatus, ConfirmationPolicy
from bookings.services import get_today_ist
from common.models import AuditAction, record_audit
from notifications.models import Notification, NotificationType
from .models import Payment, PaymentMethod, PaymentStatus

logger = logging.getLogger("memon_samaj")


class PaymentServiceError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def _create_notification(user, booking: Booking, ntype: str, title: str, message: str) -> None:
    try:
        Notification.objects.create(
            user=user,
            booking=booking,
            notification_type=ntype,
            title=title,
            message=message,
        )
    except Exception as exc:  # noqa: BLE001
        logger.error("Notification error for payment on %s: %s", booking.booking_reference, exc)


def _razorpay_credentials() -> tuple[str, str]:
    cfg = settings.RAZORPAY_CONFIG
    return (cfg.get("KEY_ID") or "").strip(), (cfg.get("KEY_SECRET") or "").strip()


def is_razorpay_configured() -> bool:
    key_id, key_secret = _razorpay_credentials()
    return bool(key_id and key_secret)


def compute_razorpay_signature(order_id: str, payment_id: str, secret: str) -> str:
    payload = f"{order_id}|{payment_id}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), payload, hashlib.sha256).hexdigest()


def verify_razorpay_signature(order_id: str, payment_id: str, signature: str) -> bool:
    _, secret = _razorpay_credentials()
    if not secret or not order_id or not payment_id or not signature:
        return False
    expected = compute_razorpay_signature(order_id, payment_id, secret)
    return hmac.compare_digest(expected, signature.strip())


def _create_razorpay_remote_order(*, amount_paise: int, receipt: str, notes: dict) -> dict:
    """Call Razorpay Orders REST API using Basic Auth."""
    key_id, key_secret = _razorpay_credentials()
    if not key_id or not key_secret:
        raise PaymentServiceError(
            "RAZORPAY_NOT_CONFIGURED",
            "Online payment gateway (Razorpay) is not configured yet. "
            "Please add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in backend .env, "
            "or pay cash at the Samaj office.",
            status_code=503,
        )

    body = json.dumps({
        "amount": amount_paise,
        "currency": "INR",
        "receipt": receipt[:40],
        "notes": notes,
    }).encode("utf-8")

    token = base64.b64encode(f"{key_id}:{key_secret}".encode("utf-8")).decode("ascii")
    req = urllib.request.Request(
        "https://api.razorpay.com/v1/orders",
        data=body,
        method="POST",
        headers={
            "Authorization": f"Basic {token}",
            "Content-Type": "application/json",
        },
    )

    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="ignore")
        logger.error("Razorpay order HTTP %s: %s", exc.code, err_body)
        raise PaymentServiceError(
            "RAZORPAY_ORDER_FAILED",
            "Unable to create Razorpay payment order. Please check gateway credentials or try again.",
            status_code=502,
        ) from exc
    except Exception as exc:
        logger.error("Razorpay order request error: %s", exc)
        raise PaymentServiceError(
            "RAZORPAY_CONNECTION_ERROR",
            "Could not reach Razorpay payment gateway. Please try again shortly.",
            status_code=502,
        ) from exc


def _evaluate_booking_confirmation(booking: Booking, actor=None, ip_address: str | None = None) -> bool:
    """
    Transition an APPROVED booking to CONFIRMED when the hall's configured
    confirmation policy is satisfied, and auto-generate/refresh its official PDF Pavti.
    Must run inside an atomic transaction holding a lock on `booking`.
    """
    from receipts.services import generate_or_refresh_receipt_for_booking

    if booking.status == BookingStatus.CONFIRMED:
        # Refresh existing Pavti PDF with updated payment totals
        try:
            generate_or_refresh_receipt_for_booking(
                booking=booking,
                issued_by=actor,
                ip_address=ip_address,
            )
        except Exception as exc:  # noqa: BLE001
            logger.error("Failed refreshing Pavti for %s: %s", booking.booking_reference, exc)
        return False

    if booking.status != BookingStatus.APPROVED:
        return False

    policy = booking.hall.confirmation_policy
    paid = booking.amount_paid

    if policy == ConfirmationPolicy.FULL:
        satisfied = paid >= booking.total_amount and (booking.total_amount == Decimal("0.00") or paid > Decimal("0.00"))
    else:
        required = booking.advance_amount_required
        if required <= Decimal("0.00") and booking.total_amount > Decimal("0.00"):
            satisfied = paid > Decimal("0.00")
        else:
            satisfied = paid >= required

    if not satisfied:
        return False

    booking.status = BookingStatus.CONFIRMED
    booking.save(update_fields=["status", "updated_at"])

    record_audit(
        action=AuditAction.BOOKING_CONFIRMED,
        entity_type="Booking",
        entity_id=booking.booking_reference,
        description=(
            f"Booking {booking.booking_reference} for {booking.booking_date} confirmed "
            f"after payment threshold satisfied (paid ₹{paid}, policy={policy})."
        ),
        user=actor,
        ip_address=ip_address,
        changes={
            "previous_status": BookingStatus.APPROVED,
            "new_status": BookingStatus.CONFIRMED,
            "amount_paid": str(paid),
        },
    )

    _create_notification(
        user=booking.user,
        booking=booking,
        ntype=NotificationType.BOOKING_CONFIRMED,
        title="Booking Confirmed!",
        message=(
            f"Congratulations! Your booking {booking.booking_reference} for "
            f"{booking.booking_date} is now CONFIRMED. Your official Pavti is ready."
        ),
    )

    try:
        generate_or_refresh_receipt_for_booking(
            booking=booking,
            issued_by=actor,
            ip_address=ip_address,
        )
    except Exception as exc:  # noqa: BLE001
        logger.error("Auto Pavti generation failed for %s: %s", booking.booking_reference, exc)

    return True


def _validate_booking_payable(booking: Booking, amount: Decimal) -> None:
    if booking.status not in (BookingStatus.APPROVED, BookingStatus.CONFIRMED):
        raise PaymentServiceError(
            "BOOKING_NOT_PAYABLE",
            f"Payments can only be made for APPROVED or CONFIRMED bookings (current status: {booking.status}).",
            status_code=409,
        )

    if amount <= Decimal("0.00"):
        raise PaymentServiceError(
            "INVALID_AMOUNT",
            "Payment amount must be greater than zero.",
            status_code=400,
        )

    balance = booking.balance_amount
    if balance <= Decimal("0.00"):
        raise PaymentServiceError(
            "ALREADY_PAID",
            "This booking is already fully paid.",
            status_code=409,
        )

    if amount > balance:
        raise PaymentServiceError(
            "AMOUNT_EXCEEDS_BALANCE",
            f"Payment amount ₹{amount} exceeds remaining balance ₹{balance}.",
            status_code=400,
        )


def create_online_payment_order(
    *,
    booking_id: int,
    user,
    amount: Decimal,
    ip_address: str | None = None,
) -> tuple[Payment, dict]:
    """
    Create a Razorpay order and record a PENDING Payment in PostgreSQL.
    """
    with transaction.atomic():
        try:
            booking = (
                Booking.objects.select_for_update()
                .select_related("user", "hall")
                .get(pk=booking_id)
            )
        except Booking.DoesNotExist as exc:
            raise PaymentServiceError("BOOKING_NOT_FOUND", "Booking not found.", status_code=404) from exc

        if not user.is_admin and booking.user_id != user.id:
            raise PaymentServiceError("FORBIDDEN", "You can only pay for your own booking.", status_code=403)

        _validate_booking_payable(booking, amount)

        amount_paise = int((amount * Decimal("100")).quantize(Decimal("1")))
        remote_order = _create_razorpay_remote_order(
            amount_paise=amount_paise,
            receipt=booking.booking_reference,
            notes={
                "booking_reference": booking.booking_reference,
                "booking_date": booking.booking_date.isoformat(),
                "customer_mobile": booking.user.mobile_number,
            },
        )

        payment = Payment.objects.create(
            booking=booking,
            payment_method=PaymentMethod.ONLINE,
            payment_status=PaymentStatus.PENDING,
            amount=amount,
            razorpay_order_id=remote_order["id"],
            notes=f"Online payment initiated for {booking.booking_reference}",
        )

        record_audit(
            action=AuditAction.PAYMENT_INITIATED,
            entity_type="Payment",
            entity_id=payment.id,
            description=(
                f"Razorpay order {remote_order['id']} created for {booking.booking_reference} "
                f"(amount ₹{amount})."
            ),
            user=user,
            ip_address=ip_address,
            changes={"razorpay_order_id": remote_order["id"], "amount": str(amount)},
        )

    key_id, _ = _razorpay_credentials()
    checkout_payload = {
        "key_id": key_id,
        "order_id": remote_order["id"],
        "amount_paise": amount_paise,
        "amount_inr": str(amount),
        "currency": "INR",
        "name": booking.hall.name,
        "description": f"Booking {booking.booking_reference} ({booking.booking_date})",
        "prefill": {
            "name": booking.user.full_name,
            "contact": booking.user.mobile_number,
            "email": booking.user.email or "",
        },
    }
    return payment, checkout_payload


def verify_and_complete_online_payment(
    *,
    razorpay_order_id: str,
    razorpay_payment_id: str,
    razorpay_signature: str,
    user=None,
    ip_address: str | None = None,
) -> tuple[Payment, bool]:
    """
    Strictly verify Razorpay HMAC-SHA256 signature on the backend before
    marking a Payment successful and confirming the booking.
    """
    invalid_sig_detected = False

    with transaction.atomic():
        try:
            payment = (
                Payment.objects.select_for_update()
                .select_related("booking", "booking__hall", "booking__user")
                .get(razorpay_order_id=razorpay_order_id)
            )
        except Payment.DoesNotExist as exc:
            raise PaymentServiceError(
                "ORDER_NOT_FOUND",
                "Payment order not found.",
                status_code=404,
            ) from exc

        booking = Booking.objects.select_for_update().select_related("hall", "user").get(pk=payment.booking_id)

        if user and not user.is_admin and booking.user_id != user.id:
            raise PaymentServiceError("FORBIDDEN", "Not authorized for this payment.", status_code=403)

        # Idempotent return if already verified
        if payment.payment_status == PaymentStatus.SUCCESS:
            return payment, booking.status == BookingStatus.CONFIRMED

        if not verify_razorpay_signature(razorpay_order_id, razorpay_payment_id, razorpay_signature):
            payment.payment_status = PaymentStatus.FAILED
            payment.razorpay_payment_id = razorpay_payment_id
            payment.notes = "Razorpay signature verification failed."
            payment.save(update_fields=["payment_status", "razorpay_payment_id", "notes", "updated_at"])

            record_audit(
                action=AuditAction.PAYMENT_FAILED,
                entity_type="Payment",
                entity_id=payment.id,
                description=(
                    f"Razorpay signature verification FAILED for order {razorpay_order_id} "
                    f"({booking.booking_reference})."
                ),
                user=user,
                ip_address=ip_address,
            )
            invalid_sig_detected = True
        else:
            payment.payment_status = PaymentStatus.SUCCESS
            payment.razorpay_payment_id = razorpay_payment_id
            payment.razorpay_signature = razorpay_signature
            payment.payment_date = get_today_ist()
            payment.save(
                update_fields=[
                    "payment_status",
                    "razorpay_payment_id",
                    "razorpay_signature",
                    "payment_date",
                    "updated_at",
                ]
            )

            record_audit(
                action=AuditAction.PAYMENT_SUCCESS,
                entity_type="Payment",
                entity_id=payment.id,
                description=(
                    f"Verified Razorpay payment {razorpay_payment_id} of ₹{payment.amount} "
                    f"for {booking.booking_reference}."
                ),
                user=user,
                ip_address=ip_address,
                changes={"razorpay_payment_id": razorpay_payment_id, "amount": str(payment.amount)},
            )

            _create_notification(
                user=booking.user,
                booking=booking,
                ntype=NotificationType.PAYMENT_RECEIVED,
                title="Online Payment Received",
                message=(
                    f"Payment of ₹{payment.amount} for {booking.booking_reference} has been verified. "
                    f"Remaining balance: ₹{booking.balance_amount}."
                ),
            )

            confirmed = _evaluate_booking_confirmation(booking, actor=user, ip_address=ip_address)
            return payment, confirmed

    if invalid_sig_detected:
        raise PaymentServiceError(
            "INVALID_SIGNATURE",
            "Payment signature verification failed. Payment was NOT accepted.",
            status_code=400,
        )
    return payment, False


def process_razorpay_webhook(raw_body: bytes, webhook_signature: str) -> str:
    """
    Verify Razorpay webhook signature using RAZORPAY_WEBHOOK_SECRET and process event.
    """
    webhook_secret = (settings.RAZORPAY_CONFIG.get("WEBHOOK_SECRET") or "").strip()
    if not webhook_secret:
        raise PaymentServiceError(
            "WEBHOOK_NOT_CONFIGURED",
            "Razorpay webhook secret is not configured.",
            status_code=503,
        )

    expected = hmac.new(
        webhook_secret.encode("utf-8"), raw_body, hashlib.sha256
    ).hexdigest()
    if not webhook_signature or not hmac.compare_digest(expected, webhook_signature.strip()):
        raise PaymentServiceError("INVALID_WEBHOOK_SIGNATURE", "Invalid webhook signature.", status_code=400)

    payload = json.loads(raw_body.decode("utf-8"))
    event = payload.get("event", "")
    entity = (payload.get("payload") or {}).get("payment", {}).get("entity", {})
    order_id = entity.get("order_id", "")
    payment_id = entity.get("id", "")

    if not order_id:
        return f"Ignored event {event}: no order_id"

    with transaction.atomic():
        payment = (
            Payment.objects.select_for_update()
            .filter(razorpay_order_id=order_id)
            .first()
        )
        if not payment:
            return f"Ignored event {event}: order {order_id} not found"

        booking = Booking.objects.select_for_update().select_related("hall", "user").get(pk=payment.booking_id)

        if event == "payment.captured":
            if payment.payment_status != PaymentStatus.SUCCESS:
                payment.payment_status = PaymentStatus.SUCCESS
                payment.razorpay_payment_id = payment_id
                payment.payment_date = get_today_ist()
                payment.notes = "Confirmed via Razorpay webhook"
                payment.save(
                    update_fields=[
                        "payment_status",
                        "razorpay_payment_id",
                        "payment_date",
                        "notes",
                        "updated_at",
                    ]
                )
                record_audit(
                    action=AuditAction.PAYMENT_SUCCESS,
                    entity_type="Payment",
                    entity_id=payment.id,
                    description=f"Webhook payment.captured for {booking.booking_reference} (₹{payment.amount}).",
                )
                _evaluate_booking_confirmation(booking)
            return "captured_processed"

        if event == "payment.failed" and payment.payment_status == PaymentStatus.PENDING:
            payment.payment_status = PaymentStatus.FAILED
            payment.razorpay_payment_id = payment_id
            payment.notes = "Failed via Razorpay webhook"
            payment.save(update_fields=["payment_status", "razorpay_payment_id", "notes", "updated_at"])
            record_audit(
                action=AuditAction.PAYMENT_FAILED,
                entity_type="Payment",
                entity_id=payment.id,
                description=f"Webhook payment.failed for {booking.booking_reference}.",
            )
            return "failed_processed"

    return f"Event {event} acknowledged"


def record_offline_payment(
    *,
    booking_id: int,
    admin_user,
    amount: Decimal,
    payment_date: date,
    payment_reference: str,
    notes: str = "",
    ip_address: str | None = None,
) -> tuple[Payment, bool]:
    """
    Admin records an offline cash payment received at the Samaj office.
    Supports partial payments; triggers confirmation when threshold is reached.
    """
    with transaction.atomic():
        try:
            booking = (
                Booking.objects.select_for_update()
                .select_related("hall", "user")
                .get(pk=booking_id)
            )
        except Booking.DoesNotExist as exc:
            raise PaymentServiceError("BOOKING_NOT_FOUND", "Booking not found.", status_code=404) from exc

        _validate_booking_payable(booking, amount)

        payment = Payment.objects.create(
            booking=booking,
            payment_method=PaymentMethod.OFFLINE,
            payment_status=PaymentStatus.SUCCESS,
            amount=amount,
            payment_reference=payment_reference.strip(),
            received_by=admin_user,
            payment_date=payment_date,
            notes=notes.strip(),
        )

        record_audit(
            action=AuditAction.OFFLINE_PAYMENT_RECORDED,
            entity_type="Payment",
            entity_id=payment.id,
            description=(
                f"Admin {admin_user.full_name} recorded offline cash payment of ₹{amount} "
                f"for {booking.booking_reference} (ref: {payment.payment_reference})."
            ),
            user=admin_user,
            ip_address=ip_address,
            changes={
                "booking_reference": booking.booking_reference,
                "amount": str(amount),
                "payment_reference": payment.payment_reference,
                "payment_date": payment_date.isoformat(),
            },
        )

        _create_notification(
            user=booking.user,
            booking=booking,
            ntype=NotificationType.PAYMENT_RECEIVED,
            title="Office Cash Payment Recorded",
            message=(
                f"Samaj office recorded your cash payment of ₹{amount} for "
                f"{booking.booking_reference}. Remaining balance: ₹{booking.balance_amount}."
            ),
        )

        confirmed = _evaluate_booking_confirmation(
            booking, actor=admin_user, ip_address=ip_address
        )
        return payment, confirmed



def _fetch_razorpay_order_payments(order_id: str) -> list[dict]:
    """Query Razorpay Orders Payments API for authoritative status on an order."""
    key_id, key_secret = _razorpay_credentials()
    if not key_id or not key_secret:
        raise PaymentServiceError(
            "RAZORPAY_NOT_CONFIGURED",
            "Razorpay API keys are not configured on the server.",
            status_code=503,
        )

    token = base64.b64encode(f"{key_id}:{key_secret}".encode("utf-8")).decode("ascii")
    req = urllib.request.Request(
        f"https://api.razorpay.com/v1/orders/{order_id}/payments",
        method="GET",
        headers={"Authorization": f"Basic {token}"},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data.get("items", [])
    except Exception as exc:
        logger.error("Razorpay order status check failed for %s: %s", order_id, exc)
        raise PaymentServiceError(
            "RAZORPAY_SYNC_FAILED",
            "Could not reach Razorpay to verify payment status. Please try again shortly.",
            status_code=502,
        ) from exc


def sync_online_payment_status(
    *,
    payment_id: int,
    user,
    ip_address: str | None = None,
) -> tuple[Payment, bool, str]:
    """
    Reconcile a PENDING online payment directly with Razorpay's servers.
    Useful when a customer's phone loses internet right after bank/UPI debit.
    Returns (payment, booking_confirmed, status_message).
    """
    with transaction.atomic():
        try:
            payment = (
                Payment.objects.select_for_update()
                .select_related("booking", "booking__hall", "booking__user")
                .get(pk=payment_id)
            )
        except Payment.DoesNotExist as exc:
            raise PaymentServiceError("PAYMENT_NOT_FOUND", "Payment record not found.", status_code=404) from exc

        booking = Booking.objects.select_for_update().select_related("hall", "user").get(pk=payment.booking_id)

        if not user.is_admin and booking.user_id != user.id:
            raise PaymentServiceError("FORBIDDEN", "Not authorized to check this payment.", status_code=403)

        if payment.payment_method != PaymentMethod.ONLINE or not payment.razorpay_order_id:
            raise PaymentServiceError(
                "NOT_ONLINE_PAYMENT",
                "Only online Razorpay orders can be synced with Razorpay.",
                status_code=400,
            )

        if payment.payment_status == PaymentStatus.SUCCESS:
            return payment, booking.status == BookingStatus.CONFIRMED, "Payment is already verified and successful."

        items = _fetch_razorpay_order_payments(payment.razorpay_order_id)
        captured = next((item for item in items if item.get("status") == "captured"), None)

        if captured:
            rzp_pay_id = captured.get("id", "")
            payment.payment_status = PaymentStatus.SUCCESS
            payment.razorpay_payment_id = rzp_pay_id
            payment.payment_date = get_today_ist()
            payment.notes = "Reconciled via Razorpay Order Sync API"
            payment.save(
                update_fields=[
                    "payment_status",
                    "razorpay_payment_id",
                    "payment_date",
                    "notes",
                    "updated_at",
                ]
            )
            record_audit(
                action=AuditAction.PAYMENT_SUCCESS,
                entity_type="Payment",
                entity_id=payment.id,
                description=(
                    f"Synced captured Razorpay payment {rzp_pay_id} (₹{payment.amount}) "
                    f"for {booking.booking_reference}."
                ),
                user=user,
                ip_address=ip_address,
            )
            _create_notification(
                user=booking.user,
                booking=booking,
                ntype=NotificationType.PAYMENT_RECEIVED,
                title="Payment Synced & Verified",
                message=(
                    f"Your payment of ₹{payment.amount} for {booking.booking_reference} "
                    f"was verified with Razorpay (ID: {rzp_pay_id})."
                ),
            )
            confirmed = _evaluate_booking_confirmation(booking, actor=user, ip_address=ip_address)
            return payment, confirmed, f"Captured payment {rzp_pay_id} synced successfully!"

        if items and all(item.get("status") == "failed" for item in items):
            last_item = items[-1]
            payment.payment_status = PaymentStatus.FAILED
            payment.razorpay_payment_id = last_item.get("id", "")
            payment.notes = f"Synced as failed from Razorpay: {last_item.get('error_description', 'Bank failed')}"
            payment.save(update_fields=["payment_status", "razorpay_payment_id", "notes", "updated_at"])
            record_audit(
                action=AuditAction.PAYMENT_FAILED,
                entity_type="Payment",
                entity_id=payment.id,
                description=f"Synced FAILED Razorpay status for {booking.booking_reference}.",
                user=user,
                ip_address=ip_address,
            )
            return payment, False, "Razorpay confirms this transaction failed (any bank hold is auto-refunded)."

        return payment, False, "No captured payment found yet on Razorpay for this order (still PENDING)."
