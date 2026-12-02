"""
bookings/reports.py
===================
Live Dashboard aggregations, period Reports, CSV export, and ReportLab PDF export (Phase 8).
All dates and boundaries strictly use Asia/Kolkata timezone.
"""

import calendar
import csv
import io
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from django.db.models import Count, Q, Sum
from django.db.models.functions import Coalesce
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

from accounts.models import User, UserRole
from common.models import AuditLog
from payments.models import Payment, PaymentMethod, PaymentStatus
from receipts.models import Receipt
from .models import Booking, BookingStatus, Hall
from .services import expire_stale_pending_bookings, get_active_hall, get_samaj_tz, get_today_ist


def _month_shift(year: int, month: int, delta: int) -> tuple[int, int]:
    total = year * 12 + (month - 1) + delta
    new_year, new_month_idx = divmod(total, 12)
    return new_year, new_month_idx + 1


def _ist_day_bounds(start_d: date, end_d: date) -> tuple[datetime, datetime]:
    tz = get_samaj_tz()
    start_dt = datetime.combine(start_d, time.min, tzinfo=tz)
    end_dt = datetime.combine(end_d + timedelta(days=1), time.min, tzinfo=tz)
    return start_dt, end_dt


def _decimal_str(val: Decimal | None) -> str:
    return f"{(val or Decimal('0.00')):.2f}"


def build_dashboard_payload(months_count: int = 6) -> dict:
    """Aggregate live KPIs, monthly booking/revenue series, upcoming events, and recent activity."""
    expire_stale_pending_bookings()
    hall = get_active_hall()
    today = get_today_ist()
    now_utc = timezone.now()
    soon_cutoff = now_utc + timedelta(hours=6)

    bookings_qs = Booking.objects.all()
    status_rows = bookings_qs.values("status").annotate(total=Count("id"))
    status_map = {s: 0 for s in BookingStatus.values}
    for row in status_rows:
        status_map[row["status"]] = row["total"]

    pending_count = status_map[BookingStatus.PENDING]
    approved_count = status_map[BookingStatus.APPROVED]
    confirmed_count = status_map[BookingStatus.CONFIRMED]
    cancelled_rejected_count = (
        status_map[BookingStatus.CANCELLED]
        + status_map[BookingStatus.REJECTED]
        + status_map[BookingStatus.EXPIRED]
    )

    expiring_soon_count = Booking.objects.filter(
        status=BookingStatus.PENDING,
        pending_expires_at__isnull=False,
        pending_expires_at__lte=soon_cutoff,
    ).count()

    # All-time verified payments
    verified_payments = Payment.objects.filter(payment_status=PaymentStatus.SUCCESS)
    pay_agg = verified_payments.aggregate(
        total=Coalesce(Sum("amount"), Decimal("0.00")),
        online=Coalesce(Sum("amount", filter=Q(payment_method=PaymentMethod.ONLINE)), Decimal("0.00")),
        offline=Coalesce(Sum("amount", filter=Q(payment_method=PaymentMethod.OFFLINE)), Decimal("0.00")),
    )

    # Current IST month revenue & bookings
    cur_month_start = date(today.year, today.month, 1)
    cur_month_end = date(today.year, today.month, calendar.monthrange(today.year, today.month)[1])
    cm_start_dt, cm_end_dt = _ist_day_bounds(cur_month_start, cur_month_end)
    this_month_revenue = verified_payments.filter(
        created_at__gte=cm_start_dt,
        created_at__lt=cm_end_dt,
    ).aggregate(total=Coalesce(Sum("amount"), Decimal("0.00")))["total"]
    this_month_bookings = bookings_qs.filter(
        booking_date__range=(cur_month_start, cur_month_end)
    ).exclude(status__in=[BookingStatus.REJECTED, BookingStatus.CANCELLED, BookingStatus.EXPIRED]).count()

    # Outstanding balance across active APPROVED / CONFIRMED bookings
    active_payables = bookings_qs.filter(
        status__in=[BookingStatus.APPROVED, BookingStatus.CONFIRMED]
    ).prefetch_related("payments")
    outstanding_balance = Decimal("0.00")
    for b in active_payables:
        outstanding_balance += b.balance_amount

    # Monthly chart series
    clamped_months = max(3, min(12, months_count))
    monthly_series = []
    for offset in range(-(clamped_months - 1), 1):
        y, m = _month_shift(today.year, today.month, offset)
        last_day = calendar.monthrange(y, m)[1]
        m_start = date(y, m, 1)
        m_end = date(y, m, last_day)
        dt_start, dt_end = _ist_day_bounds(m_start, m_end)

        m_bookings = bookings_qs.filter(booking_date__range=(m_start, m_end))
        m_confirmed = m_bookings.filter(status=BookingStatus.CONFIRMED).count()
        m_total = m_bookings.count()

        m_pay = verified_payments.filter(created_at__gte=dt_start, created_at__lt=dt_end).aggregate(
            total=Coalesce(Sum("amount"), Decimal("0.00")),
            online=Coalesce(Sum("amount", filter=Q(payment_method=PaymentMethod.ONLINE)), Decimal("0.00")),
            offline=Coalesce(Sum("amount", filter=Q(payment_method=PaymentMethod.OFFLINE)), Decimal("0.00")),
        )

        monthly_series.append({
            "month": f"{y:04d}-{m:02d}",
            "label": m_start.strftime("%b %Y"),
            "short_label": m_start.strftime("%b"),
            "bookings_total": m_total,
            "confirmed_count": m_confirmed,
            "revenue_total": _decimal_str(m_pay["total"]),
            "online_revenue": _decimal_str(m_pay["online"]),
            "offline_revenue": _decimal_str(m_pay["offline"]),
        })

    # Upcoming confirmed events
    upcoming_qs = (
        bookings_qs.filter(status=BookingStatus.CONFIRMED, booking_date__gte=today)
        .select_related("user")
        .prefetch_related("payments")
        .order_by("booking_date")[:6]
    )
    upcoming_confirmed = [
        {
            "id": b.id,
            "booking_reference": b.booking_reference,
            "booking_date": b.booking_date.isoformat(),
            "customer_name": b.user.full_name,
            "customer_mobile": b.user.mobile_number,
            "function_type_display": b.get_function_type_display(),
            "amount_paid": _decimal_str(b.amount_paid),
            "balance_amount": _decimal_str(b.balance_amount),
            "payment_status": b.payment_status,
        }
        for b in upcoming_qs
    ]

    # Recent activity feed from AuditLog
    recent_logs = AuditLog.objects.select_related("user").order_by("-created_at")[:8]
    recent_activity = [
        {
            "id": log.id,
            "action": log.action,
            "action_display": log.get_action_display(),
            "entity_type": log.entity_type,
            "entity_id": log.entity_id,
            "description": log.description,
            "actor_name": log.user.full_name if log.user else "System",
            "created_at": log.created_at.isoformat(),
        }
        for log in recent_logs
    ]

    return {
        "as_of_date": today.isoformat(),
        "hall": (
            {
                "id": hall.id,
                "name": hall.name,
                "capacity": hall.capacity,
                "booking_price": _decimal_str(hall.booking_price),
                "advance_amount": _decimal_str(hall.advance_amount),
                "confirmation_policy": hall.confirmation_policy,
            }
            if hall
            else None
        ),
        "kpis": {
            "total_bookings": sum(status_map.values()),
            "pending_count": pending_count,
            "approved_count": approved_count,
            "confirmed_count": confirmed_count,
            "cancelled_or_rejected_count": cancelled_rejected_count,
            "expiring_soon_count": expiring_soon_count,
            "total_collected": _decimal_str(pay_agg["total"]),
            "online_collected": _decimal_str(pay_agg["online"]),
            "offline_collected": _decimal_str(pay_agg["offline"]),
            "this_month_revenue": _decimal_str(this_month_revenue),
            "this_month_bookings": this_month_bookings,
            "outstanding_balance": _decimal_str(outstanding_balance),
            "total_receipts": Receipt.objects.count(),
            "registered_customers": User.objects.filter(role=UserRole.CUSTOMER).count(),
        },
        "status_breakdown": status_map,
        "monthly_series": monthly_series,
        "upcoming_confirmed": upcoming_confirmed,
        "recent_activity": recent_activity,
    }


def resolve_report_window(params) -> tuple[str, date, date, str]:
    """Parse period/date/month/year/start_date/end_date into (period, start_date, end_date, label)."""
    today = get_today_ist()
    period = (params.get("period") or "monthly").strip().lower()

    if period == "daily":
        raw_date = (params.get("date") or "").strip()
        try:
            target = date.fromisoformat(raw_date) if raw_date else today
        except ValueError as exc:
            raise ValueError("Invalid date. Use YYYY-MM-DD.") from exc
        return "daily", target, target, f"Daily Report — {target.strftime('%d %b %Y')}"

    if period == "yearly":
        raw_year = (params.get("year") or "").strip()
        try:
            y = int(raw_year) if raw_year else today.year
            if y < 2000 or y > 2100:
                raise ValueError
        except ValueError as exc:
            raise ValueError("Invalid year. Use YYYY.") from exc
        start_d = date(y, 1, 1)
        end_d = date(y, 12, 31)
        return "yearly", start_d, end_d, f"Annual Report — {y}"

    if period == "custom":
        raw_start = (params.get("start_date") or "").strip()
        raw_end = (params.get("end_date") or "").strip()
        try:
            start_d = date.fromisoformat(raw_start) if raw_start else today.replace(day=1)
            end_d = date.fromisoformat(raw_end) if raw_end else today
        except ValueError as exc:
            raise ValueError("Invalid custom date range. Use YYYY-MM-DD.") from exc
        if end_d < start_d:
            raise ValueError("End date must be on or after start date.")
        return (
            "custom",
            start_d,
            end_d,
            f"Custom Report — {start_d.strftime('%d %b %Y')} to {end_d.strftime('%d %b %Y')}",
        )

    # Default: monthly
    raw_month = (params.get("month") or "").strip()
    if raw_month:
        try:
            parts = raw_month.split("-")
            if len(parts) != 2:
                raise ValueError
            y, m = int(parts[0]), int(parts[1])
            start_d = date(y, m, 1)
        except ValueError as exc:
            raise ValueError("Invalid month. Use YYYY-MM.") from exc
    else:
        start_d = date(today.year, today.month, 1)

    end_d = date(start_d.year, start_d.month, calendar.monthrange(start_d.year, start_d.month)[1])
    return "monthly", start_d, end_d, f"Monthly Report — {start_d.strftime('%B %Y')}"


def build_report_payload(params) -> dict:
    """Compile live booking & payment report for the selected window."""
    expire_stale_pending_bookings()
    period, start_d, end_d, period_label = resolve_report_window(params)
    status_filter = (params.get("status") or "ALL").strip().upper()
    start_dt, end_dt = _ist_day_bounds(start_d, end_d)

    bookings_qs = (
        Booking.objects.filter(booking_date__range=(start_d, end_d))
        .select_related("user", "hall")
        .prefetch_related("payments")
        .order_by("booking_date", "created_at")
    )
    if status_filter and status_filter != "ALL" and status_filter in BookingStatus.values:
        bookings_qs = bookings_qs.filter(status=status_filter)

    bookings_list = list(bookings_qs)

    payments_in_period = (
        Payment.objects.filter(
            payment_status=PaymentStatus.SUCCESS,
            created_at__gte=start_dt,
            created_at__lt=end_dt,
        )
        .select_related("booking", "booking__user", "received_by")
        .order_by("-created_at")
    )

    pay_totals = payments_in_period.aggregate(
        total=Coalesce(Sum("amount"), Decimal("0.00")),
        online=Coalesce(Sum("amount", filter=Q(payment_method=PaymentMethod.ONLINE)), Decimal("0.00")),
        offline=Coalesce(Sum("amount", filter=Q(payment_method=PaymentMethod.OFFLINE)), Decimal("0.00")),
    )

    function_breakdown: dict[str, dict] = {}
    status_counts = {s: 0 for s in BookingStatus.values}
    booking_contract_value = Decimal("0.00")
    booking_paid_total = Decimal("0.00")
    booking_outstanding = Decimal("0.00")

    booking_rows = []
    for b in bookings_list:
        status_counts[b.status] = status_counts.get(b.status, 0) + 1
        paid = b.amount_paid
        bal = b.balance_amount
        if b.status not in (BookingStatus.REJECTED, BookingStatus.CANCELLED, BookingStatus.EXPIRED):
            booking_contract_value += b.total_amount
            booking_paid_total += paid
            if b.status in (BookingStatus.APPROVED, BookingStatus.CONFIRMED):
                booking_outstanding += bal

        ft_label = b.get_function_type_display()
        if ft_label not in function_breakdown:
            function_breakdown[ft_label] = {"function_type": ft_label, "count": 0, "collected": Decimal("0.00")}
        function_breakdown[ft_label]["count"] += 1
        function_breakdown[ft_label]["collected"] += paid

        receipt_no = ""
        try:
            receipt_no = b.receipt.receipt_number
        except Receipt.DoesNotExist:
            receipt_no = ""

        booking_rows.append({
            "id": b.id,
            "booking_reference": b.booking_reference,
            "booking_date": b.booking_date.isoformat(),
            "customer_name": b.user.full_name,
            "customer_mobile": b.user.mobile_number,
            "function_type_display": ft_label,
            "status": b.status,
            "status_display": b.get_status_display(),
            "payment_status": b.payment_status,
            "total_amount": _decimal_str(b.total_amount),
            "amount_paid": _decimal_str(paid),
            "balance_amount": _decimal_str(bal),
            "receipt_number": receipt_no,
        })

    payment_rows = [
        {
            "id": p.id,
            "booking_reference": p.booking.booking_reference,
            "booking_date": p.booking.booking_date.isoformat(),
            "customer_name": p.booking.user.full_name,
            "customer_mobile": p.booking.user.mobile_number,
            "payment_method": p.payment_method,
            "payment_method_display": p.get_payment_method_display(),
            "amount": _decimal_str(p.amount),
            "reference": p.razorpay_payment_id or p.payment_reference or f"TXN-{p.id}",
            "received_by_name": p.received_by.full_name if p.received_by else "Razorpay Gateway",
            "created_at": p.created_at.isoformat(),
        }
        for p in payments_in_period
    ]

    return {
        "period": period,
        "period_label": period_label,
        "start_date": start_d.isoformat(),
        "end_date": end_d.isoformat(),
        "status_filter": status_filter,
        "summary": {
            "total_bookings": len(bookings_list),
            "confirmed_bookings": status_counts[BookingStatus.CONFIRMED],
            "pending_bookings": status_counts[BookingStatus.PENDING],
            "approved_bookings": status_counts[BookingStatus.APPROVED],
            "cancelled_rejected_expired": (
                status_counts[BookingStatus.CANCELLED]
                + status_counts[BookingStatus.REJECTED]
                + status_counts[BookingStatus.EXPIRED]
            ),
            "booking_contract_value": _decimal_str(booking_contract_value),
            "paid_against_period_bookings": _decimal_str(booking_paid_total),
            "outstanding_on_period_bookings": _decimal_str(booking_outstanding),
            "collections_in_period_total": _decimal_str(pay_totals["total"]),
            "collections_online": _decimal_str(pay_totals["online"]),
            "collections_offline": _decimal_str(pay_totals["offline"]),
            "transactions_count": len(payment_rows),
        },
        "function_breakdown": [
            {
                "function_type": v["function_type"],
                "count": v["count"],
                "collected": _decimal_str(v["collected"]),
            }
            for v in sorted(function_breakdown.values(), key=lambda item: item["count"], reverse=True)
        ],
        "bookings": booking_rows,
        "payments": payment_rows,
    }


def render_report_csv(report: dict) -> bytes:
    """Render structured report payload as UTF-8 CSV (with BOM for Excel)."""
    buf = io.StringIO()
    writer = csv.writer(buf)

    hall = get_active_hall()
    hall_name = hall.name if hall else "Memon Samaj Wadi"
    writer.writerow([hall_name, report["period_label"]])
    writer.writerow([f"Window: {report['start_date']} to {report['end_date']}", f"Status Filter: {report['status_filter']}"])
    writer.writerow([])

    s = report["summary"]
    writer.writerow(["Summary Metric", "Value"])
    writer.writerow(["Total Bookings (Event Date in Window)", s["total_bookings"]])
    writer.writerow(["Confirmed Bookings", s["confirmed_bookings"]])
    writer.writerow(["Pending Bookings", s["pending_bookings"]])
    writer.writerow(["Approved Bookings", s["approved_bookings"]])
    writer.writerow(["Cancelled / Rejected / Expired", s["cancelled_rejected_expired"]])
    writer.writerow(["Active Contract Value (INR)", s["booking_contract_value"]])
    writer.writerow(["Outstanding Balance on Active Bookings (INR)", s["outstanding_on_period_bookings"]])
    writer.writerow(["Collections Received in Window (INR)", s["collections_in_period_total"]])
    writer.writerow(["Online Collections (Razorpay, INR)", s["collections_online"]])
    writer.writerow(["Offline Cash Collections (INR)", s["collections_offline"]])
    writer.writerow([])

    writer.writerow(["BOOKINGS LEDGER"])
    writer.writerow([
        "Booking Ref",
        "Event Date",
        "Customer Name",
        "Mobile",
        "Function",
        "Booking Status",
        "Payment Status",
        "Total (INR)",
        "Paid (INR)",
        "Balance (INR)",
        "Pavti Receipt No",
    ])
    for b in report["bookings"]:
        writer.writerow([
            b["booking_reference"],
            b["booking_date"],
            b["customer_name"],
            b["customer_mobile"],
            b["function_type_display"],
            b["status"],
            b["payment_status"],
            b["total_amount"],
            b["amount_paid"],
            b["balance_amount"],
            b["receipt_number"] or "-",
        ])

    writer.writerow([])
    writer.writerow(["PAYMENTS RECEIVED IN WINDOW"])
    writer.writerow([
        "Booking Ref",
        "Customer Name",
        "Mobile",
        "Method",
        "Amount (INR)",
        "Reference / Txn ID",
        "Received By",
        "Timestamp (UTC)",
    ])
    for p in report["payments"]:
        writer.writerow([
            p["booking_reference"],
            p["customer_name"],
            p["customer_mobile"],
            p["payment_method_display"],
            p["amount"],
            p["reference"],
            p["received_by_name"],
            p["created_at"],
        ])

    return ("\ufeff" + buf.getvalue()).encode("utf-8")


def render_report_pdf(report: dict) -> bytes:
    """Render a clean landscape PDF summary + ledger table using ReportLab."""
    hall = get_active_hall()
    hall_name = hall.name if hall else "Memon Samaj Wadi"
    hall_address = hall.address if hall else ""

    buffer = io.BytesIO()
    page_w, page_h = landscape(A4)
    c = canvas.Canvas(buffer, pagesize=landscape(A4))
    c.setTitle(f"{hall_name} - {report['period_label']}")

    emerald = colors.HexColor("#064E3B")
    gold = colors.HexColor("#D4AF37")
    muted = colors.HexColor("#475569")
    border = colors.HexColor("#CBD5E1")
    bg_soft = colors.HexColor("#F8FAFC")

    def draw_header():
        c.setFillColor(emerald)
        c.rect(0, page_h - 24 * mm, page_w, 24 * mm, fill=1, stroke=0)
        c.setFillColor(gold)
        c.rect(0, page_h - 25.2 * mm, page_w, 1.2 * mm, fill=1, stroke=0)

        c.setFillColor(colors.white)
        c.setFont("Helvetica-Bold", 15)
        c.drawString(16 * mm, page_h - 11 * mm, hall_name)
        c.setFont("Helvetica", 9.5)
        c.drawString(16 * mm, page_h - 17.5 * mm, f"{report['period_label']}  |  Window: {report['start_date']} to {report['end_date']}")
        if hall_address:
            c.setFont("Helvetica", 8)
            c.drawRightString(page_w - 16 * mm, page_h - 11 * mm, hall_address[:75])
        now_ist = timezone.now().astimezone(get_samaj_tz()).strftime("%d %b %Y, %I:%M %p IST")
        c.setFont("Helvetica", 8)
        c.drawRightString(page_w - 16 * mm, page_h - 17.5 * mm, f"Generated: {now_ist}")

    draw_header()
    y = page_h - 33 * mm

    # Summary strip
    s = report["summary"]
    cards = [
        ("Total Bookings", str(s["total_bookings"])),
        ("Confirmed", str(s["confirmed_bookings"])),
        ("Collections (Window)", f"INR {s['collections_in_period_total']}"),
        ("Online / Cash", f"{s['collections_online']} / {s['collections_offline']}"),
        ("Outstanding Bal.", f"INR {s['outstanding_on_period_bookings']}"),
    ]
    card_w = (page_w - 32 * mm - 16 * mm) / len(cards)
    for idx, (lbl, val) in enumerate(cards):
        cx = 16 * mm + idx * (card_w + 4 * mm)
        c.setFillColor(bg_soft)
        c.setStrokeColor(border)
        c.roundRect(cx, y - 16 * mm, card_w, 16 * mm, 2 * mm, fill=1, stroke=1)
        c.setFillColor(muted)
        c.setFont("Helvetica", 7.5)
        c.drawString(cx + 3 * mm, y - 5.5 * mm, lbl)
        c.setFillColor(emerald)
        c.setFont("Helvetica-Bold", 10)
        c.drawString(cx + 3 * mm, y - 12 * mm, val[:28])

    y -= 24 * mm

    # Bookings table header
    col_x = [16 * mm, 46 * mm, 72 * mm, 124 * mm, 162 * mm, 192 * mm, 218 * mm, 244 * mm, 268 * mm]
    headers = ["Booking Ref", "Event Date", "Customer", "Function", "Status", "Total", "Paid", "Balance", "Pavti"]

    def draw_table_head(curr_y: float) -> float:
        c.setFillColor(emerald)
        c.rect(16 * mm, curr_y - 7 * mm, page_w - 32 * mm, 7 * mm, fill=1, stroke=0)
        c.setFillColor(colors.white)
        c.setFont("Helvetica-Bold", 8)
        for hx, title in zip(col_x, headers):
            c.drawString(hx + 1.5 * mm, curr_y - 4.8 * mm, title)
        return curr_y - 7 * mm

    c.setFillColor(emerald)
    c.setFont("Helvetica-Bold", 10)
    c.drawString(16 * mm, y, f"Bookings in Selected Period ({len(report['bookings'])})")
    y -= 4 * mm
    y = draw_table_head(y)

    if not report["bookings"]:
        c.setFillColor(muted)
        c.setFont("Helvetica-Oblique", 9)
        c.drawString(18 * mm, y - 8 * mm, "No bookings found for the selected filter window.")
    else:
        for row_idx, b in enumerate(report["bookings"]):
            if y < 22 * mm:
                c.showPage()
                draw_header()
                y = page_h - 33 * mm
                y = draw_table_head(y)

            row_h = 6.5 * mm
            if row_idx % 2 == 1:
                c.setFillColor(bg_soft)
                c.rect(16 * mm, y - row_h, page_w - 32 * mm, row_h, fill=1, stroke=0)
            c.setStrokeColor(border)
            c.line(16 * mm, y - row_h, page_w - 16 * mm, y - row_h)

            c.setFillColor(colors.HexColor("#0F172A"))
            c.setFont("Helvetica", 7.8)
            cells = [
                b["booking_reference"],
                b["booking_date"],
                f"{b['customer_name'][:20]}",
                b["function_type_display"][:18],
                b["status"],
                b["total_amount"],
                b["amount_paid"],
                b["balance_amount"],
                b["receipt_number"] or "-",
            ]
            for cx, text_val in zip(col_x, cells):
                c.drawString(cx + 1.5 * mm, y - 4.5 * mm, str(text_val))
            y -= row_h

    c.save()
    return buffer.getvalue()
