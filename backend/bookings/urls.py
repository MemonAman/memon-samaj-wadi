"""bookings/urls.py – Customer booking endpoints (Phase 5)."""

from django.urls import path
from . import views

urlpatterns = [
    path("", views.BookingCreateView.as_view(), name="booking-create"),
    path("my/", views.MyBookingsListView.as_view(), name="booking-my-list"),
    path("<int:pk>/", views.BookingDetailView.as_view(), name="booking-detail"),
    path("<int:pk>/cancel/", views.CustomerCancelBookingView.as_view(), name="booking-customer-cancel"),
]
