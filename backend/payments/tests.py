"""
payments/tests.py
=================
Automated tests for Phase 6 Online (Razorpay) and Offline (Cash) payments,
partial instalments, signature verification, webhooks, and confirmation policy.
"""

import hashlib
import hmac
import json
from datetime import timedelta
from decimal import Decimal
from unittest.mock import patch

from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from bookings.models import (
    Booking,
    BookingStatus,
    ConfirmationPolicy,
    FunctionType,
    Hall,
)
from bookings.services import get_today_ist
from common.models import AuditAction, AuditLog
from payments.models import Payment, PaymentMethod, PaymentStatus
from payments.services import compute_razorpay_signature


class PaymentManagementTests(APITestCase):
    def setUp(self):
        self.hall = Hall.objects.create(
            name="Memon Samaj Wadi",
            address="Main Road",
            capacity=500,
            booking_price=Decimal("50000.00"),
            advance_amount=Decimal("10000.00"),
            confirmation_policy=ConfirmationPolicy.ADVANCE,
            pending_expiry_hours=24,
            is_active=True,
        )
        self.admin = User.objects.create_admin_user(
            mobile_number="+919999999971",
            full_name="Samaj Treasurer",
            password="AdminPass@2026",
        )
        self.customer = User.objects.create_user(
            mobile_number="+919876543271",
            full_name="Bilal Memon",
            is_active=True,
        )
        self.other_customer = User.objects.create_user(
            mobile_number="+919876543272",
            full_name="Other User",
            is_active=True,
        )
        self.booking_approved = Booking.objects.create(
            booking_reference="MSW-2026-0101",
            user=self.customer,
            hall=self.hall,
            booking_date=get_today_ist() + timedelta(days=20),
            function_type=FunctionType.MARRIAGE,
            status=BookingStatus.APPROVED,
            total_amount=Decimal("50000.00"),
            advance_amount_required=Decimal("10000.00"),
        )
        self.booking_pending = Booking.objects.create(
            booking_reference="MSW-2026-0102",
            user=self.customer,
            hall=self.hall,
            booking_date=get_today_ist() + timedelta(days=25),
            function_type=FunctionType.ENGAGEMENT,
            status=BookingStatus.PENDING,
            total_amount=Decimal("50000.00"),
            advance_amount_required=Decimal("10000.00"),
        )

    def test_offline_partial_payments_and_confirmation_flow(self):
        # Customer cannot record offline payment
        self.client.force_authenticate(user=self.customer)
        forbid = self.client.post(
            reverse("admin-payments-offline"),
            {
                "booking_id": self.booking_approved.id,
                "amount": "10000.00",
                "payment_reference": "CASH-001",
            },
            format="json",
        )
        self.assertEqual(forbid.status_code, status.HTTP_403_FORBIDDEN)

        # Admin cannot record payment on PENDING booking
        self.client.force_authenticate(user=self.admin)
        not_approved = self.client.post(
            reverse("admin-payments-offline"),
            {
                "booking_id": self.booking_pending.id,
                "amount": "10000.00",
                "payment_reference": "CASH-002",
            },
            format="json",
        )
        self.assertEqual(not_approved.status_code, status.HTTP_409_CONFLICT)

        # Partial payment #1: ₹5,000 (< ₹10,000 advance) -> stays APPROVED, PARTIALLY_PAID
        p1 = self.client.post(
            reverse("admin-payments-offline"),
            {
                "booking_id": self.booking_approved.id,
                "amount": "5000.00",
                "payment_reference": "CASH-003",
                "notes": "First instalment",
            },
            format="json",
        )
        self.assertEqual(p1.status_code, status.HTTP_201_CREATED)
        self.assertFalse(p1.data["booking_confirmed"])
        self.assertEqual(p1.data["booking"]["status"], BookingStatus.APPROVED)
        self.assertEqual(p1.data["booking"]["payment_status"], "PARTIALLY_PAID")
        self.assertEqual(p1.data["booking"]["balance_amount"], "45000.00")

        # Partial payment #2: ₹5,000 (total ₹10,000 == advance) -> becomes CONFIRMED!
        p2 = self.client.post(
            reverse("admin-payments-offline"),
            {
                "booking_id": self.booking_approved.id,
                "amount": "5000.00",
                "payment_reference": "CASH-004",
            },
            format="json",
        )
        self.assertEqual(p2.status_code, status.HTTP_201_CREATED)
        self.assertTrue(p2.data["booking_confirmed"])
        self.assertEqual(p2.data["booking"]["status"], BookingStatus.CONFIRMED)
        self.assertEqual(p2.data["booking"]["payment_status"], "PARTIALLY_PAID")
        self.assertEqual(p2.data["booking"]["balance_amount"], "40000.00")

        # Overpayment (> remaining ₹40,000) rejected
        over = self.client.post(
            reverse("admin-payments-offline"),
            {
                "booking_id": self.booking_approved.id,
                "amount": "45000.00",
                "payment_reference": "CASH-OVER",
            },
            format="json",
        )
        self.assertEqual(over.status_code, status.HTTP_400_BAD_REQUEST)

        # Final balance payment: ₹40,000 -> payment_status becomes PAID
        p3 = self.client.post(
            reverse("admin-payments-offline"),
            {
                "booking_id": self.booking_approved.id,
                "amount": "40000.00",
                "payment_reference": "CASH-005",
            },
            format="json",
        )
        self.assertEqual(p3.status_code, status.HTTP_201_CREATED)
        self.assertEqual(p3.data["booking"]["payment_status"], "PAID")
        self.assertEqual(p3.data["booking"]["balance_amount"], "0.00")

        # Admin payments list shows ₹50,000 offline collected
        plist = self.client.get(reverse("admin-payments-list"))
        self.assertEqual(plist.status_code, status.HTTP_200_OK)
        self.assertEqual(plist.data["summary"]["offline_collected"], "50000.00")
        self.assertEqual(plist.data["count"], 3)

    @override_settings(
        RAZORPAY_CONFIG={
            "KEY_ID": "rzp_test_123456",
            "KEY_SECRET": "test_secret_xyz",
            "WEBHOOK_SECRET": "wh_secret_abc",
        }
    )
    @patch("payments.services._create_razorpay_remote_order")
    def test_online_razorpay_signature_verification_and_webhook(self, mock_remote):
        mock_remote.return_value = {"id": "order_RZP_001", "amount": 1000000, "currency": "INR"}

        # Other customer cannot create order for Bilal's booking
        self.client.force_authenticate(user=self.other_customer)
        r_forbid = self.client.post(
            reverse("payment-create-order"),
            {"booking_id": self.booking_approved.id, "amount": "10000.00"},
            format="json",
        )
        self.assertEqual(r_forbid.status_code, status.HTTP_403_FORBIDDEN)

        # Owner creates order
        self.client.force_authenticate(user=self.customer)
        r_order = self.client.post(
            reverse("payment-create-order"),
            {"booking_id": self.booking_approved.id, "amount": "10000.00"},
            format="json",
        )
        self.assertEqual(r_order.status_code, status.HTTP_201_CREATED)
        self.assertEqual(r_order.data["razorpay"]["order_id"], "order_RZP_001")

        # Forged signature MUST fail and mark payment FAILED
        r_bad = self.client.post(
            reverse("payment-verify"),
            {
                "razorpay_order_id": "order_RZP_001",
                "razorpay_payment_id": "pay_RZP_999",
                "razorpay_signature": "forged_signature_value",
            },
            format="json",
        )
        self.assertEqual(r_bad.status_code, status.HTTP_400_BAD_REQUEST)
        self.booking_approved.refresh_from_db()
        self.assertEqual(self.booking_approved.status, BookingStatus.APPROVED)
        self.assertTrue(
            AuditLog.objects.filter(action=AuditAction.PAYMENT_FAILED).exists()
        )

        # Create second order and verify with valid HMAC-SHA256 signature
        mock_remote.return_value = {"id": "order_RZP_002", "amount": 1000000, "currency": "INR"}
        r_order2 = self.client.post(
            reverse("payment-create-order"),
            {"booking_id": self.booking_approved.id, "amount": "10000.00"},
            format="json",
        )
        self.assertEqual(r_order2.status_code, status.HTTP_201_CREATED)

        valid_sig = compute_razorpay_signature(
            "order_RZP_002", "pay_RZP_VALID", "test_secret_xyz"
        )
        r_ok = self.client.post(
            reverse("payment-verify"),
            {
                "razorpay_order_id": "order_RZP_002",
                "razorpay_payment_id": "pay_RZP_VALID",
                "razorpay_signature": valid_sig,
            },
            format="json",
        )
        self.assertEqual(r_ok.status_code, status.HTTP_200_OK)
        self.assertTrue(r_ok.data["booking_confirmed"])
        self.assertEqual(r_ok.data["booking"]["status"], BookingStatus.CONFIRMED)

        # Webhook test for remaining balance order
        mock_remote.return_value = {"id": "order_RZP_003", "amount": 4000000, "currency": "INR"}
        self.client.post(
            reverse("payment-create-order"),
            {"booking_id": self.booking_approved.id, "amount": "40000.00"},
            format="json",
        )
        wh_body = json.dumps({
            "event": "payment.captured",
            "payload": {"payment": {"entity": {"id": "pay_WH_003", "order_id": "order_RZP_003"}}},
        }).encode("utf-8")
        wh_sig = hmac.new(b"wh_secret_abc", wh_body, hashlib.sha256).hexdigest()

        self.client.force_authenticate(user=None)
        r_wh = self.client.post(
            reverse("payment-webhook"),
            data=wh_body,
            content_type="application/json",
            HTTP_X_RAZORPAY_SIGNATURE=wh_sig,
        )
        self.assertEqual(r_wh.status_code, status.HTTP_200_OK)
        self.assertEqual(self.booking_approved.amount_paid, Decimal("50000.00"))
        self.assertEqual(self.booking_approved.payment_status, "PAID")

    def test_full_payment_confirmation_policy(self):
        self.hall.confirmation_policy = ConfirmationPolicy.FULL
        self.hall.save(update_fields=["confirmation_policy"])

        self.client.force_authenticate(user=self.admin)
        r = self.client.post(
            reverse("admin-payments-offline"),
            {
                "booking_id": self.booking_approved.id,
                "amount": "10000.00",
                "payment_reference": "CASH-FULL-1",
            },
            format="json",
        )
        self.assertEqual(r.status_code, status.HTTP_201_CREATED)
        # Under FULL policy, advance alone keeps status APPROVED until full 50,000 paid
        self.assertFalse(r.data["booking_confirmed"])
        self.assertEqual(r.data["booking"]["status"], BookingStatus.APPROVED)

    @override_settings(
        RAZORPAY_CONFIG={
            "KEY_ID": "rzp_test_123456",
            "KEY_SECRET": "test_secret_xyz",
            "WEBHOOK_SECRET": "wh_secret_abc",
        }
    )
    @patch("payments.services._fetch_razorpay_order_payments")
    @patch("payments.services._create_razorpay_remote_order")
    def test_sync_pending_payment_recovers_after_network_drop(
        self, mock_remote, mock_fetch
    ):
        mock_remote.return_value = {"id": "order_NET_DROP", "amount": 1000000, "currency": "INR"}
        self.client.force_authenticate(user=self.customer)
        r_ord = self.client.post(
            reverse("payment-create-order"),
            {"booking_id": self.booking_approved.id, "amount": "10000.00"},
            format="json",
        )
        self.assertEqual(r_ord.status_code, status.HTTP_201_CREATED)
        payment_id = r_ord.data["payment"]["id"]

        # Simulate customer net dropped, Razorpay actually captured it
        mock_fetch.return_value = [{"id": "pay_CAPTURED_99", "status": "captured"}]
        r_sync = self.client.post(
            reverse("payment-sync", kwargs={"payment_id": payment_id})
        )
        self.assertEqual(r_sync.status_code, status.HTTP_200_OK)
        self.assertTrue(r_sync.data["booking_confirmed"])
        self.assertEqual(r_sync.data["booking"]["status"], BookingStatus.CONFIRMED)
        self.assertEqual(r_sync.data["payment"]["payment_status"], PaymentStatus.SUCCESS)
