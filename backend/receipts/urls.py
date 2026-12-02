"""receipts/urls.py – Official Pavti & QR verification endpoints (Phase 7)."""

from django.urls import path
from . import views

urlpatterns = [
    path("verify/<str:code>/", views.ReceiptVerifyPublicView.as_view(), name="receipt-verify-public"),
    path("<int:booking_id>/download/", views.ReceiptDownloadPDFView.as_view(), name="receipt-download-pdf"),
    path("<int:booking_id>/", views.ReceiptDetailView.as_view(), name="receipt-detail"),
]
