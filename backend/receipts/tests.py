"""
receipts/tests.py
=================
Automated tests for Phase 7 Official Digital Pavti (PDF), automatic issuance,
QR public verification, reprint audit history, and access control.
"""

import shutil
import tempfile
from datetime import timedelta
from decimal import Decimal

from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User
from bookings.models import Booking, BookingStatus, ConfirmationPolicy, FunctionType, Hall
from bookings.services import get_today_ist
from common.models import AuditAction, AuditLog
from notifications.models import Notification, NotificationType
from receipts.models import Receipt, ReceiptReprint

TEMP_MEDIA_DIR = tempfile.mkdtemp()


@override_settings(MEDIA_ROOT=TEMP_MEDIA_DIR)
class ReceiptAndPavtiTests(APITestCase):
    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(TEMP_MEDIA_DIR, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        self.hall = Hall.objects.create(
            name="Memon Samaj Wadi",
            address="Main Road, Surat",
            capacity=500,
            booking_price=Decimal("50000.00"),
            advance_amount=Decimal("10000.00"),
            confirmation_policy=ConfirmationPolicy.ADVANCE,
            contact_phone="+919876543210",
            is_active=True,
        )
        self.admin = User.objects.create_admin_user(
            mobile_number="+919999999961",
            full_name="Samaj Secretary",
            password="AdminPass@2026",
        )
        self.customer = User.objects.create_user(
            mobile_number="+919876543261",
            full_name="Tariq Memon",
            is_active=True,
        )
        self.other_user = User.objects.create_user(
            mobile_number="+919876543262",
            full_name="Stranger User",
            is_active=True,
        )
        self.booking_approved = Booking.objects.create(
            booking_reference="MSW-2026-0501",
            user=self.customer,
            hall=self.hall,
            booking_date=get_today_ist() + timedelta(days=35),
            function_type=FunctionType.MARRIAGE,
            status=BookingStatus.APPROVED,
            total_amount=Decimal("50000.00"),
            advance_amount_required=Decimal("10000.00"),
        )

    def test_auto_pavti_generation_pdf_download_reprint_and_qr_verify(self):
        # 1. Before confirmation, receipt cannot be issued (409)
        self.client.force_authenticate(user=self.customer)
        r_early = self.client.get(
            reverse("receipt-detail", kwargs={"booking_id": self.booking_approved.id})
        )
        self.assertEqual(r_early.status_code, status.HTTP_409_CONFLICT)

        # 2. Admin records ₹10,000 advance cash -> confirms booking & auto-generates Pavti!
        self.client.force_authenticate(user=self.admin)
        pay_resp = self.client.post(
            reverse("admin-payments-offline"),
            {
                "booking_id": self.booking_approved.id,
                "amount": "10000.00",
                "payment_reference": "CASH-PAVTI-01",
            },
            format="json",
        )
        self.assertEqual(pay_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(pay_resp.data["booking_confirmed"])

        receipt = Receipt.objects.get(booking=self.booking_approved)
        self.assertTrue(receipt.receipt_number.startswith("RCP-"))
        self.assertTrue(bool(receipt.pdf_file))
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditAction.RECEIPT_GENERATED,
                entity_id=receipt.receipt_number,
            ).exists()
        )
        self.assertTrue(
            Notification.objects.filter(
                user=self.customer,
                notification_type=NotificationType.RECEIPT_AVAILABLE,
            ).exists()
        )

        # 3. Other user cannot view or download Tariq's Pavti
        self.client.force_authenticate(user=self.other_user)
        r_forbid = self.client.get(
            reverse("receipt-detail", kwargs={"booking_id": self.booking_approved.id})
        )
        self.assertEqual(r_forbid.status_code, status.HTTP_403_FORBIDDEN)

        # 4. Customer views metadata & downloads binary PDF
        self.client.force_authenticate(user=self.customer)
        r_meta = self.client.get(
            reverse("receipt-detail", kwargs={"booking_id": self.booking_approved.id})
        )
        self.assertEqual(r_meta.status_code, status.HTTP_200_OK)
        self.assertEqual(r_meta.data["receipt"]["receipt_number"], receipt.receipt_number)
        self.assertTrue(r_meta.data["receipt"]["qr_image_base64"].startswith("data:image/png;base64,"))

        r_pdf = self.client.get(
            reverse("receipt-download-pdf", kwargs={"booking_id": self.booking_approved.id})
        )
        self.assertEqual(r_pdf.status_code, status.HTTP_200_OK)
        self.assertEqual(r_pdf["Content-Type"], "application/pdf")
        self.assertTrue(r_pdf.content.startswith(b"%PDF-"))

        # 5. Public QR verification endpoint works without auth & leaks NO customer PII
        self.client.force_authenticate(user=None)
        r_verify = self.client.get(
            reverse("receipt-verify-public", kwargs={"code": str(receipt.qr_verification_code)})
        )
        self.assertEqual(r_verify.status_code, status.HTTP_200_OK)
        self.assertTrue(r_verify.data["valid"])
        self.assertEqual(r_verify.data["receipt"]["receipt_number"], receipt.receipt_number)
        self.assertEqual(r_verify.data["receipt"]["hall_name"], "Memon Samaj Wadi")
        self.assertNotIn("customer_mobile", r_verify.data["receipt"])
        self.assertNotIn("customer_name", r_verify.data["receipt"])
        self.assertNotIn("amount_paid", r_verify.data["receipt"])

        # Invalid code returns valid=False with 404
        r_invalid = self.client.get(
            reverse("receipt-verify-public", kwargs={"code": "INVALID-CODE-999"})
        )
        self.assertEqual(r_invalid.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(r_invalid.data["valid"])

        # 6. Admin reprints Pavti with reason -> preserves receipt_number & logs ReceiptReprint
        self.client.force_authenticate(user=self.admin)
        r_reprint = self.client.post(
            reverse("admin-receipt-reprint", kwargs={"booking_id": self.booking_approved.id}),
            {"reason": "Customer requested duplicate printed copy"},
            format="json",
        )
        self.assertEqual(r_reprint.status_code, status.HTTP_200_OK)
        self.assertEqual(r_reprint.data["receipt"]["receipt_number"], receipt.receipt_number)
        self.assertEqual(r_reprint.data["receipt"]["reprint_count"], 1)
        self.assertEqual(ReceiptReprint.objects.filter(receipt=receipt).count(), 1)
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditAction.RECEIPT_REPRINTED,
                entity_id=receipt.receipt_number,
            ).exists()
        )
