"""
bookings/tests.py
=================
Automated tests for Phase 4 Hall Info, Availability Calendar, Pending Expiry,
and Admin Date Blocking.
"""

from datetime import date, timedelta
from decimal import Decimal
import threading

from django.core.management import call_command
from django.db import connections
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from common.models import AuditAction, AuditLog
from notifications.models import Notification
from bookings.models import (
    BlockedDate,
    Booking,
    BookingStatus,
    FunctionType,
    Hall,
)
from bookings.services import BookingServiceError, create_booking_request, get_today_ist


class HallAndAvailabilityTests(APITestCase):
    def setUp(self):
        self.hall = Hall.objects.create(
            name="Memon Samaj Wadi",
            address="Main Road, Surat",
            description="Community hall for weddings and functions.",
            capacity=600,
            booking_price=Decimal("50000.00"),
            advance_amount=Decimal("10000.00"),
            pending_expiry_hours=24,
            contact_phone="+919876543210",
            is_active=True,
        )
        self.admin = User.objects.create_admin_user(
            mobile_number="+919999999991",
            full_name="Samaj Admin",
            password="AdminPass@2026",
        )
        self.customer = User.objects.create_user(
            mobile_number="+919876543215",
            full_name="Ahmed Memon",
            is_active=True,
        )
        self.today = get_today_ist()
        # Choose a future target month (next month) so all days are >= today
        if self.today.month == 12:
            self.future_year, self.future_month = self.today.year + 1, 1
        else:
            self.future_year, self.future_month = self.today.year, self.today.month + 1
        self.future_month_str = f"{self.future_year:04d}-{self.future_month:02d}"

    def test_get_hall_details(self):
        resp = self.client.get(reverse("hall-detail"))
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertTrue(resp.data["success"])
        self.assertEqual(resp.data["hall"]["name"], "Memon Samaj Wadi")
        self.assertEqual(resp.data["hall"]["capacity"], 600)

    def test_availability_statuses_and_pending_expiry(self):
        from datetime import date

        d_pending = date(self.future_year, self.future_month, 5)
        d_confirmed = date(self.future_year, self.future_month, 10)
        d_expired = date(self.future_year, self.future_month, 12)
        d_blocked = date(self.future_year, self.future_month, 15)

        Booking.objects.create(
            booking_reference="MSW-2026-0001",
            user=self.customer,
            hall=self.hall,
            booking_date=d_pending,
            function_type=FunctionType.MARRIAGE,
            status=BookingStatus.PENDING,
            total_amount=self.hall.booking_price,
            advance_amount_required=self.hall.advance_amount,
            pending_expires_at=timezone.now() + timedelta(hours=12),
        )
        Booking.objects.create(
            booking_reference="MSW-2026-0002",
            user=self.customer,
            hall=self.hall,
            booking_date=d_confirmed,
            function_type=FunctionType.WEDDING_RECEPTION,
            status=BookingStatus.CONFIRMED,
            total_amount=self.hall.booking_price,
            advance_amount_required=self.hall.advance_amount,
        )
        expired_booking = Booking.objects.create(
            booking_reference="MSW-2026-0003",
            user=self.customer,
            hall=self.hall,
            booking_date=d_expired,
            function_type=FunctionType.ENGAGEMENT,
            status=BookingStatus.PENDING,
            total_amount=self.hall.booking_price,
            advance_amount_required=self.hall.advance_amount,
            pending_expires_at=timezone.now() - timedelta(minutes=5),
        )
        BlockedDate.objects.create(
            hall=self.hall,
            blocked_date=d_blocked,
            reason="Hall Painting",
            blocked_by=self.admin,
            is_active=True,
        )

        resp = self.client.get(
            reverse("hall-availability"),
            {"month": self.future_month_str},
        )
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        days_map = {d["date"]: d for d in resp.data["days"]}

        self.assertEqual(days_map[d_pending.isoformat()]["status"], "PENDING")
        self.assertFalse(days_map[d_pending.isoformat()]["is_selectable"])

        self.assertEqual(days_map[d_confirmed.isoformat()]["status"], "CONFIRMED")
        self.assertFalse(days_map[d_confirmed.isoformat()]["is_selectable"])

        self.assertEqual(days_map[d_blocked.isoformat()]["status"], "BLOCKED")
        self.assertFalse(days_map[d_blocked.isoformat()]["is_selectable"])

        # Expired pending booking must be auto-expired & date released as AVAILABLE
        self.assertEqual(days_map[d_expired.isoformat()]["status"], "AVAILABLE")
        self.assertTrue(days_map[d_expired.isoformat()]["is_selectable"])

        expired_booking.refresh_from_db()
        self.assertEqual(expired_booking.status, BookingStatus.EXPIRED)
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditAction.BOOKING_EXPIRED,
                entity_id="MSW-2026-0003",
            ).exists()
        )

        # Customer calendar must NOT leak customer names/mobiles
        self.assertNotIn("booking", days_map[d_confirmed.isoformat()])

    def test_admin_block_unblock_and_conflict_checks(self):
        from datetime import date

        target_date = date(self.future_year, self.future_month, 20)
        booked_date = date(self.future_year, self.future_month, 22)

        Booking.objects.create(
            booking_reference="MSW-2026-0010",
            user=self.customer,
            hall=self.hall,
            booking_date=booked_date,
            function_type=FunctionType.MARRIAGE,
            status=BookingStatus.APPROVED,
            total_amount=self.hall.booking_price,
            advance_amount_required=self.hall.advance_amount,
        )

        # Non-admin must be forbidden
        self.client.force_authenticate(user=self.customer)
        r_forbid = self.client.get(reverse("admin-calendar"))
        self.assertEqual(r_forbid.status_code, status.HTTP_403_FORBIDDEN)

        # Admin authenticates
        self.client.force_authenticate(user=self.admin)

        # Admin calendar shows customer details
        cal_resp = self.client.get(
            reverse("admin-calendar"), {"month": self.future_month_str}
        )
        self.assertEqual(cal_resp.status_code, status.HTTP_200_OK)
        admin_days = {d["date"]: d for d in cal_resp.data["days"]}
        self.assertEqual(admin_days[booked_date.isoformat()]["status"], "APPROVED")
        self.assertEqual(
            admin_days[booked_date.isoformat()]["booking"]["customer_name"],
            "Ahmed Memon",
        )

        # Blocking a booked date fails with 409
        r_conflict = self.client.post(
            reverse("admin-calendar-block"),
            {"date": booked_date.isoformat(), "reason": "Test block"},
            format="json",
        )
        self.assertEqual(r_conflict.status_code, status.HTTP_409_CONFLICT)

        # Blocking a past date fails with 400
        past_date = self.today - timedelta(days=1)
        r_past = self.client.post(
            reverse("admin-calendar-block"),
            {"date": past_date.isoformat(), "reason": "Past date"},
            format="json",
        )
        self.assertEqual(r_past.status_code, status.HTTP_400_BAD_REQUEST)

        # Blocking an available future date succeeds
        r_block = self.client.post(
            reverse("admin-calendar-block"),
            {"date": target_date.isoformat(), "reason": "Annual Maintenance"},
            format="json",
        )
        self.assertEqual(r_block.status_code, status.HTTP_201_CREATED)
        block_id = r_block.data["block"]["id"]

        # Re-blocking same date returns 409
        r_dup = self.client.post(
            reverse("admin-calendar-block"),
            {"date": target_date.isoformat(), "reason": "Duplicate"},
            format="json",
        )
        self.assertEqual(r_dup.status_code, status.HTTP_409_CONFLICT)

        # Unblocking releases the date and logs audit
        r_unblock = self.client.delete(
            reverse("admin-calendar-unblock", kwargs={"pk": block_id})
        )
        self.assertEqual(r_unblock.status_code, status.HTTP_200_OK)
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditAction.DATE_BLOCKED, entity_id=str(block_id)
            ).exists()
        )
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditAction.DATE_UNBLOCKED, entity_id=str(block_id)
            ).exists()
        )


class BookingLifecycleTests(APITestCase):
    def setUp(self):
        self.hall = Hall.objects.create(
            name="Memon Samaj Wadi",
            address="Main Road",
            capacity=500,
            booking_price=Decimal("50000.00"),
            advance_amount=Decimal("10000.00"),
            pending_expiry_hours=24,
            is_active=True,
        )
        self.admin = User.objects.create_admin_user(
            mobile_number="+919999999981",
            full_name="Samaj Admin",
            password="AdminPass@2026",
        )
        self.customer1 = User.objects.create_user(
            mobile_number="+919876543281",
            full_name="Customer One",
            is_active=True,
        )
        self.customer2 = User.objects.create_user(
            mobile_number="+919876543282",
            full_name="Customer Two",
            is_active=True,
        )
        self.target_date = get_today_ist() + timedelta(days=30)

    def test_create_approve_reject_cancel_and_rebook(self):
        # 1. Customer 1 submits booking request
        self.client.force_authenticate(user=self.customer1)
        resp = self.client.post(
            reverse("booking-create"),
            {
                "booking_date": self.target_date.isoformat(),
                "function_type": FunctionType.MARRIAGE,
                "function_description": "Nikah & Valima",
                "customer_address": "Memon Street",
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        b1_id = resp.data["booking"]["id"]
        b1_ref = resp.data["booking"]["booking_reference"]
        self.assertTrue(b1_ref.startswith(f"MSW-{self.target_date.year}-"))
        self.assertEqual(resp.data["booking"]["status"], BookingStatus.PENDING)
        self.assertEqual(resp.data["booking"]["payment_status"], "UNPAID")

        # Admin pending-summary endpoint reports 1 pending booking for sidebar badge & popup
        self.client.force_authenticate(user=self.admin)
        ps_resp = self.client.get(reverse("admin-bookings-pending-summary"))
        self.assertEqual(ps_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(ps_resp.data["pending_count"], 1)
        self.assertEqual(ps_resp.data["latest_pending"]["booking_reference"], b1_ref)

        # 2. Customer 2 tries same date -> 409 conflict
        self.client.force_authenticate(user=self.customer2)
        dup = self.client.post(
            reverse("booking-create"),
            {
                "booking_date": self.target_date.isoformat(),
                "function_type": FunctionType.ENGAGEMENT,
            },
            format="json",
        )
        self.assertEqual(dup.status_code, status.HTTP_409_CONFLICT)

        # Customer 2 cannot view Customer 1's booking
        forbid = self.client.get(reverse("booking-detail", kwargs={"pk": b1_id}))
        self.assertEqual(forbid.status_code, status.HTTP_403_FORBIDDEN)

        # 3. Admin approves -> then rejects (or tests reject path cleanly)
        self.client.force_authenticate(user=self.admin)
        app_resp = self.client.post(
            reverse("admin-booking-approve", kwargs={"pk": b1_id}),
            {"admin_notes": "Verified with committee"},
            format="json",
        )
        self.assertEqual(app_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(app_resp.data["booking"]["status"], BookingStatus.APPROVED)

        # Notification created for Customer 1
        self.assertTrue(
            Notification.objects.filter(user=self.customer1, booking_id=b1_id).count() >= 2
        )

        # 4. Admin cancels with reason -> date becomes available again
        can_resp = self.client.post(
            reverse("admin-booking-cancel", kwargs={"pk": b1_id}),
            {"cancellation_reason": "Customer requested date change"},
            format="json",
        )
        self.assertEqual(can_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(can_resp.data["booking"]["status"], BookingStatus.CANCELLED)

        # 5. Customer 2 can now book the released date!
        self.client.force_authenticate(user=self.customer2)
        rebook = self.client.post(
            reverse("booking-create"),
            {
                "booking_date": self.target_date.isoformat(),
                "function_type": FunctionType.FAMILY_FUNCTION,
            },
            format="json",
        )
        self.assertEqual(rebook.status_code, status.HTTP_201_CREATED)
        b2_id = rebook.data["booking"]["id"]

        # 6. Admin rejects Customer 2 -> requires reason, releases date
        self.client.force_authenticate(user=self.admin)
        bad_rej = self.client.post(
            reverse("admin-booking-reject", kwargs={"pk": b2_id}),
            {"rejection_reason": ""},
            format="json",
        )
        self.assertEqual(bad_rej.status_code, status.HTTP_400_BAD_REQUEST)

        rej = self.client.post(
            reverse("admin-booking-reject", kwargs={"pk": b2_id}),
            {"rejection_reason": "Maintenance overlap"},
            format="json",
        )
        self.assertEqual(rej.status_code, status.HTTP_200_OK)
        self.assertEqual(rej.data["booking"]["status"], BookingStatus.REJECTED)

        # 7. Blocked date cannot be booked
        blocked_date = self.target_date + timedelta(days=5)
        self.client.post(
            reverse("admin-calendar-block"),
            {"date": blocked_date.isoformat(), "reason": "Samaj AGM"},
            format="json",
        )
        self.client.force_authenticate(user=self.customer1)
        blk_book = self.client.post(
            reverse("booking-create"),
            {
                "booking_date": blocked_date.isoformat(),
                "function_type": FunctionType.OTHER,
            },
            format="json",
        )
        self.assertEqual(blk_book.status_code, status.HTTP_409_CONFLICT)

    def test_notifications_and_expire_command(self):
        past_exp_date = self.target_date + timedelta(days=10)
        b = Booking.objects.create(
            booking_reference="MSW-2026-9991",
            user=self.customer1,
            hall=self.hall,
            booking_date=past_exp_date,
            function_type=FunctionType.MARRIAGE,
            status=BookingStatus.PENDING,
            total_amount=self.hall.booking_price,
            advance_amount_required=self.hall.advance_amount,
            pending_expires_at=timezone.now() - timedelta(minutes=1),
        )
        call_command("expire_pending_bookings")
        b.refresh_from_db()
        self.assertEqual(b.status, BookingStatus.EXPIRED)

        self.client.force_authenticate(user=self.customer1)
        notif_resp = self.client.get(reverse("notifications-list"))
        self.assertEqual(notif_resp.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(notif_resp.data["unread_count"], 1)

        read_all = self.client.post(reverse("notifications-read-all"))
        self.assertEqual(read_all.status_code, status.HTTP_200_OK)
        notif_resp2 = self.client.get(reverse("notifications-list"))
        self.assertEqual(notif_resp2.data["unread_count"], 0)


class BookingConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.hall = Hall.objects.create(
            name="Memon Samaj Wadi",
            address="Main Road",
            capacity=500,
            booking_price=Decimal("50000.00"),
            advance_amount=Decimal("10000.00"),
            pending_expiry_hours=24,
            is_active=True,
        )
        self.u1 = User.objects.create_user(
            mobile_number="+919876500001", full_name="Concurrent 1", is_active=True
        )
        self.u2 = User.objects.create_user(
            mobile_number="+919876500002", full_name="Concurrent 2", is_active=True
        )
        self.target_date = get_today_ist() + timedelta(days=45)

    def test_simultaneous_booking_requests_only_one_succeeds(self):
        results = []
        barrier = threading.Barrier(2)

        def worker(user):
            try:
                barrier.wait(timeout=5)
                b = create_booking_request(
                    user=user,
                    hall=self.hall,
                    booking_date=self.target_date,
                    function_type=FunctionType.MARRIAGE,
                )
                results.append(("ok", b.booking_reference))
            except BookingServiceError as exc:
                results.append(("conflict", exc.code))
            finally:
                connections.close_all()

        t1 = threading.Thread(target=worker, args=(self.u1,))
        t2 = threading.Thread(target=worker, args=(self.u2,))
        t1.start()
        t2.start()
        t1.join()
        t2.join()

        outcomes = [r[0] for r in results]
        self.assertEqual(outcomes.count("ok"), 1)
        self.assertEqual(outcomes.count("conflict"), 1)
        self.assertEqual(
            Booking.objects.filter(hall=self.hall, booking_date=self.target_date).count(),
            1,
        )
