"""
receipts/services.py
====================
Official Digital Pavti (PDF) generation using ReportLab & QRCode.

Features:
  - Sequential unique receipt numbers: RCP-YYYY-NNNNNN
  - Professional Memon Samaj Wadi PDF layout (Deep Green + Warm Gold accents)
  - Embedded Samaj logo (or MSW emblem), booking & payment details, QR code,
    authorized signature box, official stamp area, and terms & conditions.
  - Preserves reprint history via ReceiptReprint and AuditLog.
"""

import base64
import io
import logging
from datetime import datetime
from zoneinfo import ZoneInfo

import qrcode
from django.conf import settings
from django.core.files.base import ContentFile
from django.db import transaction
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from bookings.models import Booking, BookingStatus
from common.models import AuditAction, record_audit
from notifications.models import Notification, NotificationType
from payments.models import PaymentStatus
from .models import Receipt, ReceiptReprint

logger = logging.getLogger("memon_samaj")

DEEP_GREEN = colors.HexColor("#0F4C3A")
DARK_GREEN = colors.HexColor("#0A3528")
WARM_GOLD = colors.HexColor("#C69749")
SOFT_GREEN = colors.HexColor("#E8F3EF")
SOFT_GOLD = colors.HexColor("#FBF5E8")
TEXT_DARK = colors.HexColor("#1A2421")
TEXT_MUTED = colors.HexColor("#5B6B65")
BORDER_GREY = colors.HexColor("#CBD5E1")


class ReceiptServiceError(Exception):
    def __init__(self, code: str, message: str, status_code: int = 400):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


def _to_ist_str(dt: datetime) -> str:
    tz = ZoneInfo(settings.APP_CONFIG.get("TIMEZONE", "Asia/Kolkata"))
    return dt.astimezone(tz).strftime("%d %b %Y, %I:%M %p IST")


def build_qr_verify_url(qr_code_str: str) -> str:
    frontend = settings.APP_CONFIG.get("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    return f"{frontend}/verify-receipt/{qr_code_str}"


def generate_qr_png_bytes(payload: str) -> bytes:
    qr = qrcode.QRCode(
        version=1,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=8,
        border=2,
    )
    qr.add_data(payload)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#0A3528", back_color="#FFFFFF")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def generate_qr_base64_data_uri(payload: str) -> str:
    raw = generate_qr_png_bytes(payload)
    encoded = base64.b64encode(raw).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def _generate_receipt_number(year: int) -> str:
    prefix = f"RCP-{year}-"
    last_num = (
        Receipt.objects.filter(receipt_number__startswith=prefix)
        .order_by("-receipt_number")
        .values_list("receipt_number", flat=True)
        .first()
    )
    next_seq = 1
    if last_num:
        try:
            next_seq = int(last_num.split("-")[-1]) + 1
        except (ValueError, IndexError):
            next_seq = Receipt.objects.filter(receipt_number__startswith=prefix).count() + 1
    return f"{prefix}{next_seq:06d}"


def _wrap_text(c: canvas.Canvas, text: str, font_name: str, font_size: int, max_width: float) -> list[str]:
    """Simple word-wrapper for ReportLab multi-line fields."""
    if not text:
        return []
    words = text.replace("\n", " \n ").split(" ")
    lines: list[str] = []
    current = ""
    for word in words:
        if word == "\n":
            lines.append(current.strip())
            current = ""
            continue
        candidate = f"{current} {word}".strip()
        if c.stringWidth(candidate, font_name, font_size) <= max_width:
            current = candidate
        else:
            if current:
                lines.append(current.strip())
            current = word
    if current.strip():
        lines.append(current.strip())
    return lines


def render_pavti_pdf_bytes(receipt: Receipt) -> bytes:
    """Render a crisp, official A4 PDF Pavti using ReportLab."""
    booking = receipt.booking
    hall = booking.hall
    user = booking.user

    buffer = io.BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    margin = 16 * mm

    # ── Outer Official Frame ──
    c.setStrokeColor(DEEP_GREEN)
    c.setLineWidth(2)
    c.rect(margin - 4 * mm, margin - 4 * mm, width - 2 * (margin - 4 * mm), height - 2 * (margin - 4 * mm))
    c.setStrokeColor(WARM_GOLD)
    c.setLineWidth(0.8)
    c.rect(margin - 2 * mm, margin - 2 * mm, width - 2 * (margin - 2 * mm), height - 2 * (margin - 2 * mm))

    # ── Header Banner ──
    header_h = 34 * mm
    header_y = height - margin - header_h
    c.setFillColor(DEEP_GREEN)
    c.rect(margin, header_y, width - 2 * margin, header_h, fill=1, stroke=0)

    # Gold bottom accent line under header
    c.setFillColor(WARM_GOLD)
    c.rect(margin, header_y - 1.5 * mm, width - 2 * margin, 1.5 * mm, fill=1, stroke=0)

    # Logo or MSW Emblem on Left
    logo_size = 22 * mm
    logo_x = margin + 5 * mm
    logo_y = header_y + 6 * mm
    logo_drawn = False
    if hall.samaj_logo:
        try:
            with hall.samaj_logo.open("rb") as lf:
                img_reader = ImageReader(io.BytesIO(lf.read()))
                c.drawImage(img_reader, logo_x, logo_y, width=logo_size, height=logo_size, preserveAspectRatio=True, mask="auto")
                logo_drawn = True
        except Exception as exc:  # noqa: BLE001
            logger.warning("Could not embed hall logo in PDF: %s", exc)

    if not logo_drawn:
        c.setFillColor(DARK_GREEN)
        c.setStrokeColor(WARM_GOLD)
        c.setLineWidth(1.5)
        c.roundRect(logo_x, logo_y, logo_size, logo_size, 3 * mm, fill=1, stroke=1)
        c.setFillColor(WARM_GOLD)
        c.setFont("Helvetica-Bold", 15)
        c.drawCentredString(logo_x + logo_size / 2, logo_y + 8 * mm, "MSW")

    # Samaj Wadi Name, Address & Contact
    text_x = logo_x + logo_size + 6 * mm
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 17)
    c.drawString(text_x, header_y + 22 * mm, hall.name[:48])

    c.setFont("Helvetica", 9.5)
    c.setFillColor(colors.HexColor("#E2E8F0"))
    addr_lines = _wrap_text(c, hall.address, "Helvetica", 9.5, width - margin - text_x - 4 * mm)
    c.drawString(text_x, header_y + 15.5 * mm, addr_lines[0] if addr_lines else "")

    contact_parts = []
    if hall.contact_phone:
        contact_parts.append(f"Phone: {hall.contact_phone}")
    if hall.contact_email:
        contact_parts.append(f"Email: {hall.contact_email}")
    c.setFillColor(WARM_GOLD)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(text_x, header_y + 8 * mm, "  |  ".join(contact_parts) if contact_parts else "Community Hall Office")

    # ── Official Receipt Title Strip ──
    y = header_y - 11 * mm
    c.setFillColor(SOFT_GOLD)
    c.setStrokeColor(WARM_GOLD)
    c.setLineWidth(0.8)
    c.rect(margin, y, width - 2 * margin, 9 * mm, fill=1, stroke=1)
    c.setFillColor(DARK_GREEN)
    c.setFont("Helvetica-Bold", 12)
    c.drawCentredString(width / 2, y + 2.8 * mm, "OFFICIAL DIGITAL BOOKING RECEIPT (PAVTI)")

    # ── Receipt Number & Dates Strip ──
    y -= 14 * mm
    c.setFillColor(SOFT_GREEN)
    c.setStrokeColor(BORDER_GREY)
    c.rect(margin, y, width - 2 * margin, 11 * mm, fill=1, stroke=1)

    c.setFillColor(TEXT_DARK)
    c.setFont("Helvetica-Bold", 10)
    c.drawString(margin + 4 * mm, y + 4 * mm, f"Receipt No: {receipt.receipt_number}")
    c.drawCentredString(width / 2 + 4 * mm, y + 4 * mm, f"Booking Ref: {booking.booking_reference}")
    c.setFont("Helvetica", 9)
    c.drawRightString(width - margin - 4 * mm, y + 4 * mm, f"Issued: {_to_ist_str(receipt.issued_at)}")

    # ── Section 1: Booking & Customer Information ──
    y -= 10 * mm
    c.setFillColor(DEEP_GREEN)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(margin, y, "BOOKING & CUSTOMER DETAILS")
    c.setStrokeColor(WARM_GOLD)
    c.setLineWidth(1)
    c.line(margin, y - 2 * mm, width - margin, y - 2 * mm)

    y -= 8 * mm
    col1_x = margin + 3 * mm
    col2_x = width / 2 + 4 * mm

    booking_rows = [
        ("Customer Name", user.full_name, "Mobile Number", user.mobile_number),
        ("Hall Name", hall.name, "Function Type", booking.get_function_type_display()),
        ("Booking Date", booking.booking_date.strftime("%d %B %Y (%A)"), "Booking Duration", "24 Hours (Full Calendar Date)"),
        ("Booking Status", booking.get_status_display(), "Address", (booking.customer_address or user.address or "—")[:40]),
    ]

    for lbl1, val1, lbl2, val2 in booking_rows:
        c.setFont("Helvetica-Bold", 8.5)
        c.setFillColor(TEXT_MUTED)
        c.drawString(col1_x, y, lbl1.upper())
        c.drawString(col2_x, y, lbl2.upper())

        c.setFont("Helvetica-Bold", 10)
        c.setFillColor(TEXT_DARK)
        c.drawString(col1_x, y - 4.5 * mm, str(val1)[:42])
        c.drawString(col2_x, y - 4.5 * mm, str(val2)[:42])
        y -= 11.5 * mm

    if booking.function_description:
        c.setFont("Helvetica-Bold", 8.5)
        c.setFillColor(TEXT_MUTED)
        c.drawString(col1_x, y, "FUNCTION DETAILS")
        c.setFont("Helvetica", 9.5)
        c.setFillColor(TEXT_DARK)
        c.drawString(col1_x, y - 4.5 * mm, booking.function_description[:95])
        y -= 11 * mm

    # ── Section 2: Payment Summary ──
    y -= 4 * mm
    c.setFillColor(DEEP_GREEN)
    c.setFont("Helvetica-Bold", 11)
    c.drawString(margin, y, "PAYMENT INFORMATION")
    c.setStrokeColor(WARM_GOLD)
    c.line(margin, y - 2 * mm, width - margin, y - 2 * mm)

    success_payments = list(
        booking.payments.filter(payment_status=PaymentStatus.SUCCESS).order_by("created_at")
    )
    methods_used = sorted({p.get_payment_method_display() for p in success_payments})
    methods_str = ", ".join(methods_used) if methods_used else "—"

    y -= 8 * mm
    pay_box_h = 30 * mm
    c.setFillColor(colors.HexColor("#F8FAFC"))
    c.setStrokeColor(BORDER_GREY)
    c.rect(margin, y - pay_box_h + 4 * mm, width - 2 * margin, pay_box_h, fill=1, stroke=1)

    pay_rows = [
        ("Total Booking Amount", f"INR {booking.total_amount:,.2f}", "Payment Method(s)", methods_str),
        ("Total Amount Paid", f"INR {booking.amount_paid:,.2f}", "Payment Status", booking.payment_status),
        ("Remaining Balance", f"INR {booking.balance_amount:,.2f}", "Advance Required", f"INR {booking.advance_amount_required:,.2f}"),
    ]

    py = y - 1 * mm
    for lbl1, val1, lbl2, val2 in pay_rows:
        c.setFont("Helvetica", 9)
        c.setFillColor(TEXT_MUTED)
        c.drawString(col1_x, py, f"{lbl1}:")
        c.drawString(col2_x, py, f"{lbl2}:")
        c.setFont("Helvetica-Bold", 9.5)
        c.setFillColor(TEXT_DARK)
        c.drawString(col1_x + 38 * mm, py, str(val1))
        c.drawString(col2_x + 34 * mm, py, str(val2)[:32])
        py -= 8.5 * mm

    # Individual payment transactions list (up to 4 latest)
    y -= pay_box_h + 2 * mm
    if success_payments:
        c.setFont("Helvetica-Bold", 8.5)
        c.setFillColor(TEXT_MUTED)
        c.drawString(col1_x, y, "VERIFIED TRANSACTIONS:")
        y -= 4.5 * mm
        c.setFont("Helvetica", 8.5)
        c.setFillColor(TEXT_DARK)
        for p in success_payments[:4]:
            ref = p.razorpay_payment_id or p.payment_reference or f"PAY-{p.id}"
            pdate = p.payment_date.strftime("%d %b %Y") if p.payment_date else p.created_at.strftime("%d %b %Y")
            c.drawString(
                col1_x + 2 * mm,
                y,
                f"• {pdate} | {p.get_payment_method_display()} | INR {p.amount:,.2f} | Ref: {ref}",
            )
            y -= 4.5 * mm

    # ── Section 3: QR Code, Authorized Signature & Official Stamp ──
    footer_block_y = margin + 36 * mm
    qr_payload = build_qr_verify_url(str(receipt.qr_verification_code))
    qr_bytes = generate_qr_png_bytes(qr_payload)
    qr_size = 28 * mm

    # QR Box on Left
    c.drawImage(ImageReader(io.BytesIO(qr_bytes)), margin + 2 * mm, footer_block_y + 4 * mm, width=qr_size, height=qr_size)
    c.setFont("Helvetica-Bold", 7.5)
    c.setFillColor(DARK_GREEN)
    c.drawString(margin + 2 * mm, footer_block_y, "SCAN TO VERIFY RECEIPT")
    c.setFont("Helvetica", 6.8)
    c.setFillColor(TEXT_MUTED)
    c.drawString(margin + 2 * mm, footer_block_y - 3.5 * mm, f"Code: {receipt.qr_verification_code}")

    # Official Stamp Placeholder (Center)
    stamp_x = width / 2 - 14 * mm
    c.setStrokeColor(DEEP_GREEN)
    c.setLineWidth(1)
    c.setDash(3, 2)
    c.circle(stamp_x + 14 * mm, footer_block_y + 18 * mm, 13 * mm, stroke=1, fill=0)
    c.setDash()
    c.setFont("Helvetica-Bold", 7.5)
    c.setFillColor(DEEP_GREEN)
    c.drawCentredString(stamp_x + 14 * mm, footer_block_y + 19 * mm, "MEMON SAMAJ")
    c.drawCentredString(stamp_x + 14 * mm, footer_block_y + 15 * mm, "OFFICIAL STAMP")

    # Authorized Signature (Right)
    sig_x = width - margin - 52 * mm
    c.setStrokeColor(TEXT_DARK)
    c.setLineWidth(0.8)
    c.line(sig_x, footer_block_y + 8 * mm, width - margin - 4 * mm, footer_block_y + 8 * mm)
    c.setFont("Helvetica-Bold", 8.5)
    c.setFillColor(TEXT_DARK)
    c.drawCentredString(sig_x + 24 * mm, footer_block_y + 3.5 * mm, "Authorized Signatory")
    c.setFont("Helvetica", 7.5)
    c.setFillColor(TEXT_MUTED)
    c.drawCentredString(sig_x + 24 * mm, footer_block_y, hall.name[:32])

    # ── Terms & Conditions Bottom Strip ──
    terms_y = margin + 22 * mm
    c.setStrokeColor(BORDER_GREY)
    c.line(margin, terms_y + 4 * mm, width - margin, terms_y + 4 * mm)
    c.setFont("Helvetica-Bold", 8)
    c.setFillColor(DEEP_GREEN)
    c.drawString(margin, terms_y, "TERMS & CONDITIONS:")
    terms_text = " ".join(
        part for part in [hall.payment_rules, hall.cancellation_rules] if part
    ) or "1. Booking is valid strictly for the specified calendar date (24 hours). 2. Please carry this Pavti at the Samaj office."
    wrapped_terms = _wrap_text(c, terms_text, "Helvetica", 7.5, width - 2 * margin)[:3]
    c.setFont("Helvetica", 7.5)
    c.setFillColor(TEXT_MUTED)
    ty = terms_y - 4 * mm
    for line in wrapped_terms:
        c.drawString(margin, ty, line)
        ty -= 3.5 * mm

    c.showPage()
    c.save()
    return buffer.getvalue()


def generate_or_refresh_receipt_for_booking(
    *,
    booking: Booking,
    issued_by=None,
    is_reprint: bool = False,
    reprint_reason: str = "",
    ip_address: str | None = None,
) -> Receipt:
    """
    Generate the official Receipt & PDF Pavti for a CONFIRMED booking.
    If the receipt already exists, regenerates the PDF with up-to-date payment
    totals without changing receipt_number or qr_verification_code.
    """
    if booking.status != BookingStatus.CONFIRMED:
        raise ReceiptServiceError(
            "BOOKING_NOT_CONFIRMED",
            f"Official Pavti can only be issued for CONFIRMED bookings (current status: {booking.status}).",
            status_code=409,
        )

    with transaction.atomic():
        locked_booking = (
            Booking.objects.select_for_update()
            .select_related("hall", "user")
            .prefetch_related("payments")
            .get(pk=booking.pk)
        )

        receipt = Receipt.objects.filter(booking=locked_booking).first()
        created_new = receipt is None

        if created_new:
            receipt_number = _generate_receipt_number(locked_booking.booking_date.year)
            receipt = Receipt.objects.create(
                booking=locked_booking,
                receipt_number=receipt_number,
                issued_by=issued_by,
                issued_at=timezone.now(),
            )

        pdf_bytes = render_pavti_pdf_bytes(receipt)
        filename = f"{receipt.receipt_number}.pdf"
        if receipt.pdf_file:
            # Remove old stored file before saving updated PDF
            receipt.pdf_file.delete(save=False)
        receipt.pdf_file.save(filename, ContentFile(pdf_bytes), save=True)

        if created_new:
            record_audit(
                action=AuditAction.RECEIPT_GENERATED,
                entity_type="Receipt",
                entity_id=receipt.receipt_number,
                description=(
                    f"Official Pavti {receipt.receipt_number} generated for booking "
                    f"{locked_booking.booking_reference}."
                ),
                user=issued_by,
                ip_address=ip_address,
                changes={"booking_reference": locked_booking.booking_reference},
            )
            try:
                Notification.objects.create(
                    user=locked_booking.user,
                    booking=locked_booking,
                    notification_type=NotificationType.RECEIPT_AVAILABLE,
                    title="Official Pavti Ready",
                    message=(
                        f"Your official Pavti {receipt.receipt_number} for booking "
                        f"{locked_booking.booking_reference} is ready to download and share."
                    ),
                )
            except Exception as exc:  # noqa: BLE001
                logger.error("Failed receipt notification: %s", exc)
        elif is_reprint:
            ReceiptReprint.objects.create(
                receipt=receipt,
                reprinted_by=issued_by,
                reason=reprint_reason.strip() or "Admin reprint requested",
            )
            record_audit(
                action=AuditAction.RECEIPT_REPRINTED,
                entity_type="Receipt",
                entity_id=receipt.receipt_number,
                description=(
                    f"Pavti {receipt.receipt_number} reprinted by "
                    f"{issued_by.full_name if issued_by else 'Admin'}. "
                    f"Reason: {reprint_reason or 'Standard reprint'}"
                ),
                user=issued_by,
                ip_address=ip_address,
            )

    return receipt
