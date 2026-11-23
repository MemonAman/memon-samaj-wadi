"""accounts/urls.py – Authentication endpoints."""

from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView
from . import views

urlpatterns = [
    # Customer auth (OTP-based)
    path("register/",    views.RegisterView.as_view(),  name="auth-register"),
    path("send-otp/",    views.SendOTPView.as_view(),   name="auth-send-otp"),
    path("verify-otp/",  views.VerifyOTPView.as_view(), name="auth-verify-otp"),

    # Admin auth (password-based)
    path("admin-login/", views.AdminLoginView.as_view(), name="auth-admin-login"),

    # Shared
    path("logout/",      views.LogoutView.as_view(),    name="auth-logout"),
    path("profile/",     views.ProfileView.as_view(),   name="auth-profile"),
    path("dev-otp/",     views.DevOTPView.as_view(),    name="auth-dev-otp"),

    # JWT token refresh (used by both mobile and admin dashboard)
    path("token/refresh/", TokenRefreshView.as_view(),  name="token-refresh"),
]
