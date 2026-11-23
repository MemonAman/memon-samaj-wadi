"""
accounts/tests.py
=================
Automated tests for Phase 3 Authentication & Permissions.
"""

from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import OTPVerification, User, UserRole
from common.models import AuditAction, AuditLog


class AuthenticationFlowTests(APITestCase):
    def setUp(self):
        self.admin_mobile = "+919999999998"
        self.admin_password = "StrongAdminPassword@2026"
        self.admin_user = User.objects.create_admin_user(
            mobile_number=self.admin_mobile,
            full_name="Test Committee Admin",
            password=self.admin_password,
        )

    def test_customer_register_verify_profile_and_logout(self):
        # 1. Register
        reg_resp = self.client.post(
            reverse("auth-register"),
            {
                "full_name": "Yusuf Memon",
                "mobile_number": "+919876543210",
                "email": "yusuf@example.com",
            },
            format="json",
        )
        self.assertEqual(reg_resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(reg_resp.data["success"])

        otp_obj = OTPVerification.objects.get(
            mobile_number="+919876543210", purpose="REGISTER", is_verified=False
        )

        # User must be inactive until OTP verification
        user = User.objects.get(mobile_number="+919876543210")
        self.assertFalse(user.is_active)

        # 2. Verify OTP
        verify_resp = self.client.post(
            reverse("auth-verify-otp"),
            {
                "mobile_number": "+919876543210",
                "otp_code": otp_obj.otp_code,
                "purpose": "REGISTER",
            },
            format="json",
        )
        self.assertEqual(verify_resp.status_code, status.HTTP_200_OK)
        self.assertIn("access", verify_resp.data)
        self.assertIn("refresh", verify_resp.data)

        user.refresh_from_db()
        self.assertTrue(user.is_active)
        self.assertEqual(user.role, UserRole.CUSTOMER)

        # 3. Profile GET & PUT
        access = verify_resp.data["access"]
        refresh = verify_resp.data["refresh"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")

        prof_resp = self.client.get(reverse("auth-profile"))
        self.assertEqual(prof_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(prof_resp.data["user"]["full_name"], "Yusuf Memon")

        upd_resp = self.client.put(
            reverse("auth-profile"),
            {"address": "Memon Colony, Surat"},
            format="json",
        )
        self.assertEqual(upd_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(upd_resp.data["user"]["address"], "Memon Colony, Surat")

        # 4. Logout blacklists refresh token
        logout_resp = self.client.post(
            reverse("auth-logout"),
            {"refresh": refresh},
            format="json",
        )
        self.assertEqual(logout_resp.status_code, status.HTTP_200_OK)

        refresh_resp = self.client.post(
            reverse("token-refresh"),
            {"refresh": refresh},
            format="json",
        )
        self.assertEqual(refresh_resp.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_otp_rate_limiting_and_invalid_attempts(self):
        User.objects.create_user(
            mobile_number="+919876543211",
            full_name="Test Customer",
            is_active=True,
        )

        # Send OTP succeeds first time
        r1 = self.client.post(
            reverse("auth-send-otp"),
            {"mobile_number": "+919876543211"},
            format="json",
        )
        self.assertEqual(r1.status_code, status.HTTP_200_OK)

        # Immediate second request is rate-limited
        r2 = self.client.post(
            reverse("auth-send-otp"),
            {"mobile_number": "+919876543211"},
            format="json",
        )
        self.assertEqual(r2.status_code, status.HTTP_429_TOO_MANY_REQUESTS)

        # Wrong OTP fails
        bad = self.client.post(
            reverse("auth-verify-otp"),
            {
                "mobile_number": "+919876543211",
                "otp_code": "000000",
                "purpose": "LOGIN",
            },
            format="json",
        )
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

    def test_admin_login_and_role_enforcement(self):
        # Customer cannot login via admin-login
        customer = User.objects.create_user(
            mobile_number="+919876543212",
            full_name="Normal Customer",
            is_active=True,
        )
        customer.set_password("SomePass123")
        customer.save()

        cust_login = self.client.post(
            reverse("auth-admin-login"),
            {"mobile_number": "+919876543212", "password": "SomePass123"},
            format="json",
        )
        self.assertEqual(cust_login.status_code, status.HTTP_403_FORBIDDEN)

        # Admin login succeeds & creates AuditLog
        adm_login = self.client.post(
            reverse("auth-admin-login"),
            {"mobile_number": self.admin_mobile, "password": self.admin_password},
            format="json",
        )
        self.assertEqual(adm_login.status_code, status.HTTP_200_OK)
        self.assertEqual(adm_login.data["user"]["role"], UserRole.ADMIN)
        self.assertTrue(
            AuditLog.objects.filter(
                action=AuditAction.ADMIN_LOGIN, entity_id=str(self.admin_user.id)
            ).exists()
        )
