"""bookings/hall_urls.py – Hall info & availability endpoints (Phase 4)."""

from django.urls import path
from . import views

urlpatterns = [
    path("", views.HallDetailView.as_view(), name="hall-detail"),
    path("availability/", views.HallAvailabilityView.as_view(), name="hall-availability"),
]
