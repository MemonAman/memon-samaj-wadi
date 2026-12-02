"""Phase 8 integration & end-to-end tests: Dashboard, Users, Reports, Hall Settings, Push Tokens."""

import io
from datetime import timedelta
from decimal import Decimal

from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from PIL import Image
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import OTPVerification, User
from bookings.models import BookingStatus, ConfirmationPolicy, FunctionType, Hall
from bookings.services import get_today_ist
from common.models import AuditAction, AuditLog
from notifications.models import DevicePushToken, Notification


def _make_test_png_bytes() -> bytes:
    buf = io.BytesIO()
    img = Image.new("RGB", (24, 24), color=(15, 76, 58))
    img.save(buf, format="PNG")
    return buf.getvalue()


class Phase8IntegrationTests(APITestCase):
    def setUp(self):
        self.hall = Hall.objects.create(
            name="Memon Samaj Wadi",
            address="Main Station Road, Memon Nagar",
            description="Community banquet hall",
            capacity=500,
            booking_price=Decimal("50000.00"),
            advance_amount=Decimal("10000.00"),
            confirmation_policy=ConfirmationPolicy.ADVANCE,
            pending_expiry_hours=24,
            contact_phone="+919900112233",
            is_active=True,
        )
        self.admin = User.objects.create_admin_user(
            mobile_number="+919999999971",
            full_name="Samaj Admin",
            password="AdminPass@2026",
        )
        self.customer = User.objects.create_user(
            mobile_number="+919876543271",
            full_name="Existing Customer",
            is_active=True,
        )

    def test_push_token_register_and_unregister(self):
        self.client.force_authenticate(user=self.customer)
        reg = self.client.post(
            reverse("notifications-push-token"),
            {"token": "ExponentPushToken[test-token-12345]", "platform": "android"},
            format="json",
        )
        self.assertEqual(reg.status_code, status.HTTP_200_OK)
        self.assertTrue(
            DevicePushToken.objects.filter(
                user=self.customer,
                token="ExponentPushToken[test-token-12345]",
                is_active=True,
            ).exists()
        )

        rem = self.client.delete(
            reverse("notifications-push-token"),
            {"token": "ExponentPushToken[test-token-12345]"},
            format="json",
        )
        self.assertEqual(rem.status_code, status.HTTP_200_OK)
        self.assertFalse(
            DevicePushToken.objects.get(
                token="ExponentPushToken[test-token-12345]"
            ).is_active
        )

    def test_admin_hall_settings_and_gallery_management(self):
        # Customer forbidden
        self.client.force_authenticate(user=self.customer)
        forbid = self.client.get(reverse("admin-hall-settings"))
        self.assertEqual(forbid.status_code, status.HTTP_403_FORBIDDEN)

        # Admin updates hall properties + logo
        self.client.force_authenticate(user=self.admin)
        logo_file = SimpleUploadedFile(
            "samaj_logo.png", _make_test_png_bytes(), content_type="image/png"
        )
        patch_resp = self.client.patch(
            reverse("admin-hall-settings"),
            {
                "name": "Memon Samaj Wadi Central",
                "address": "Updated Committee Road, Surat",
                "capacity": 650,
                "booking_price": "60000.00",
                "advance_amount": "15000.00",
                "confirmation_policy": "ADVANCE",
                "pending_expiry_hours": 36,
                "samaj_logo": logo_file,
            },
            format="multipart",
        )
        self.assertEqual(patch_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(patch_resp.data["hall"]["name"], "Memon Samaj Wadi Central")
        self.assertEqual(patch_resp.data["hall"]["capacity"], 650)
        self.assertTrue(patch_resp.data["hall"]["samaj_logo_url"])

        # Advance > Booking Price rejected cleanly
        bad_patch = self.client.patch(
            reverse("admin-hall-settings"),
            {"booking_price": "10000.00", "advance_amount": "25000.00"},
            format="json",
        )
        self.assertEqual(bad_patch.status_code, status.HTTP_400_BAD_REQUEST)

        # Upload gallery images, switch primary, delete
        img1 = SimpleUploadedFile("hall1.png", _make_test_png_bytes(), content_type="image/png")
        up1 = self.client.post(
            reverse("admin-hall-image-upload"),
            {"image": img1, "caption": "Main Banquet Hall", "is_primary": "true"},
            format="multipart",
        )
        self.assertEqual(up1.status_code, status.HTTP_201_CREATED)
        img1_id = up1.data["image"]["id"]

        img2 = SimpleUploadedFile("hall2.png", _make_test_png_bytes(), content_type="image/png")
        up2 = self.client.post(
            reverse("admin-hall-image-upload"),
            {"image": img2, "caption": "Dining Lawn", "is_primary": "false"},
            format="multipart",
        )
        self.assertEqual(up2.status_code, status.HTTP_201_CREATED)
        img2_id = up2.data["image"]["id"]

        prim = self.client.patch(
            reverse("admin-hall-image-primary", kwargs={"pk": img2_id})
        )
        self.assertEqual(prim.status_code, status.HTTP_200_OK)
        self.assertTrue(prim.data["image"]["is_primary"])

        del_resp = self.client.delete(
            reverse("admin-hall-image-delete", kwargs={"pk": img1_id})
        )
        self.assertEqual(del_resp.status_code, status.HTTP_200_OK)
        self.assertTrue(
            AuditLog.objects.filter(action=AuditAction.HALL_SETTINGS_UPDATED).exists()
        )

    def test_full_end_to_end_flow_dashboard_users_and_reports(self):
        # 1. Register new customer via OTP flow
        reg_resp = self.client.post(
            reverse("auth-register"),
            {"full_name": "E2E Customer", "mobile_number": "+919811223344"},
            format="json",
        )
        self.assertEqual(reg_resp.status_code, status.HTTP_201_CREATED)

        otp_row = OTPVerification.objects.filter(
            mobile_number="+919811223344", purpose="REGISTER"
        ).order_by("-created_at").first()
        self.assertIsNotNone(otp_row)

        verify_resp = self.client.post(
            reverse("auth-verify-otp"),
            {
                "mobile_number": "+919811223344",
                "otp_code": otp_row.otp_code,
                "purpose": "REGISTER",
            },
            format="json",
        )
        self.assertEqual(verify_resp.status_code, status.HTTP_200_OK)
        access_token = verify_resp.data["access"]
        e2e_user_id = verify_resp.data["user"]["id"]

        # 2. Customer creates booking request using real JWT header
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access_token}")
        event_date = get_today_ist() + timedelta(days=12)
        create_resp = self.client.post(
            reverse("booking-create"),
            {
                "booking_date": event_date.isoformat(),
                "function_type": FunctionType.MARRIAGE,
                "function_description": "E2E Nikah Reception",
                "customer_address": "14 Memon Society",
            },
            format="json",
        )
        self.assertEqual(create_resp.status_code, status.HTTP_201_CREATED)
        booking_id = create_resp.data["booking"]["id"]
        booking_ref = create_resp.data["booking"]["booking_reference"]

        # 3. Admin approves booking
        self.client.credentials()
        self.client.force_authenticate(user=self.admin)
        app_resp = self.client.post(
            reverse("admin-booking-approve", kwargs={"pk": booking_id}),
            {"admin_notes": "Approved for E2E test"},
            format="json",
        )
        self.assertEqual(app_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(app_resp.data["booking"]["status"], BookingStatus.APPROVED)

        # 4. Admin records offline cash advance -> transitions booking to CONFIRMED & creates Receipt
        pay_resp = self.client.post(
            reverse("admin-payments-offline"),
            {
                "booking_id": booking_id,
                "amount": "15000.00",
                "payment_date": get_today_ist().isoformat(),
                "payment_reference": "CASH-E2E-001",
                "notes": "Advance cash received",
            },
            format="json",
        )
        self.assertEqual(pay_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(pay_resp.data["booking"]["status"], BookingStatus.CONFIRMED)

        # 5. Customer downloads Pavti PDF & public QR endpoint validates receipt
        self.client.force_authenticate(user=User.objects.get(pk=e2e_user_id))
        rcp_detail = self.client.get(
            reverse("receipt-detail", kwargs={"booking_id": booking_id})
        )
        self.assertEqual(rcp_detail.status_code, status.HTTP_200_OK)
        qr_code = rcp_detail.data["receipt"]["qr_verification_code"]

        pdf_resp = self.client.get(
            reverse("receipt-download-pdf", kwargs={"booking_id": booking_id})
        )
        self.assertEqual(pdf_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(pdf_resp["Content-Type"], "application/pdf")
        self.assertTrue(pdf_resp.content.startswith(b"%PDF"))

        self.client.force_authenticate(user=None)
        verify_qr = self.client.get(
            reverse("receipt-verify-public", kwargs={"code": qr_code})
        )
        self.assertEqual(verify_qr.status_code, status.HTTP_200_OK)
        self.assertTrue(verify_qr.data["valid"])

        # Customer notifications list shows notifications generated across lifecycle
        self.client.force_authenticate(user=User.objects.get(pk=e2e_user_id))
        notif_resp = self.client.get(reverse("notifications-list"))
        self.assertEqual(notif_resp.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(notif_resp.data["notifications"]), 3)
        self.assertGreaterEqual(Notification.objects.filter(user_id=e2e_user_id).count(), 3)

        # 6. Admin Dashboard KPIs & Monthly Charts reflect live data
        self.client.force_authenticate(user=self.admin)
        dash = self.client.get(reverse("admin-dashboard"), {"months": 6})
        self.assertEqual(dash.status_code, status.HTTP_200_OK)
        self.assertEqual(dash.data["kpis"]["confirmed_count"], 1)
        self.assertEqual(Decimal(dash.data["kpis"]["offline_collected"]), Decimal("15000.00"))
        self.assertEqual(Decimal(dash.data["kpis"]["outstanding_balance"]), Decimal("35000.00"))
        self.assertEqual(dash.data["kpis"]["total_receipts"], 1)
        self.assertEqual(len(dash.data["monthly_series"]), 6)
        self.assertEqual(dash.data["upcoming_confirmed"][0]["booking_reference"], booking_ref)

        # 7. Admin User Management search, history & suspend/reactivate
        users_list = self.client.get(reverse("admin-users-list"), {"search": "9811223344"})
        self.assertEqual(users_list.status_code, status.HTTP_200_OK)
        self.assertEqual(users_list.data["count"], 1)
        self.assertEqual(users_list.data["users"][0]["confirmed_count"], 1)
        self.assertEqual(Decimal(users_list.data["users"][0]["total_spent"]), Decimal("15000.00"))

        user_detail = self.client.get(reverse("admin-user-detail", kwargs={"pk": e2e_user_id}))
        self.assertEqual(user_detail.status_code, status.HTTP_200_OK)
        self.assertEqual(len(user_detail.data["bookings"]), 1)

        suspend = self.client.patch(
            reverse("admin-user-detail", kwargs={"pk": e2e_user_id}),
            {"is_active": False, "reason": "Test suspension"},
            format="json",
        )
        self.assertEqual(suspend.status_code, status.HTTP_200_OK)
        self.assertFalse(suspend.data["user"]["is_active"])

        reactivate = self.client.patch(
            reverse("admin-user-detail", kwargs={"pk": e2e_user_id}),
            {"is_active": True},
            format="json",
        )
        self.assertEqual(reactivate.status_code, status.HTTP_200_OK)
        self.assertTrue(reactivate.data["user"]["is_active"])

        # Self-suspend blocked
        self_susp = self.client.patch(
            reverse("admin-user-detail", kwargs={"pk": self.admin.pk}),
            {"is_active": False},
            format="json",
        )
        self.assertEqual(self_susp.status_code, status.HTTP_400_BAD_REQUEST)

        # 8. Admin Reports (Monthly / Custom) + CSV + PDF exports
        month_param = f"{event_date.year:04d}-{event_date.month:02d}"
        rep = self.client.get(
            reverse("admin-reports"),
            {"period": "monthly", "month": month_param},
        )
        self.assertEqual(rep.status_code, status.HTTP_200_OK)
        self.assertEqual(rep.data["report"]["summary"]["confirmed_bookings"], 1)
        self.assertEqual(rep.data["report"]["bookings"][0]["booking_reference"], booking_ref)

        today_str = get_today_ist().isoformat()
        csv_resp = self.client.get(
            reverse("admin-reports-export", kwargs={"export_format": "csv"}),
            {"period": "custom", "start_date": today_str, "end_date": event_date.isoformat()},
        )
        self.assertEqual(csv_resp.status_code, status.HTTP_200_OK)
        self.assertIn("text/csv", csv_resp["Content-Type"])
        self.assertIn(booking_ref.encode("utf-8"), csv_resp.content)

        pdf_rep = self.client.get(
            reverse("admin-reports-export", kwargs={"export_format": "pdf"}),
            {"period": "custom", "start_date": today_str, "end_date": event_date.isoformat()},
        )
        self.assertEqual(pdf_rep.status_code, status.HTTP_200_OK)
        self.assertEqual(pdf_rep["Content-Type"], "application/pdf")
        self.assertTrue(pdf_rep.content.startswith(b"%PDF"))
