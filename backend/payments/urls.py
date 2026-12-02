"""payments/urls.py – Online payment & booking payment history endpoints (Phase 6)."""

from django.urls import path
from . import views

urlpatterns = [
    path("create-order/", views.CreatePaymentOrderView.as_view(), name="payment-create-order"),
    path("verify/", views.VerifyPaymentView.as_view(), name="payment-verify"),
    path("webhook/", views.RazorpayWebhookView.as_view(), name="payment-webhook"),
    path("<int:payment_id>/sync/", views.SyncPaymentStatusView.as_view(), name="payment-sync"),
    path("<int:booking_id>/", views.BookingPaymentsListView.as_view(), name="payment-booking-history"),
]
