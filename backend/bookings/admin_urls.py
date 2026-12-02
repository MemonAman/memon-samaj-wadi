"""bookings/admin_urls.py – Admin calendar & booking management endpoints."""

from django.urls import path
from . import views
from payments import views as payment_views
from receipts import views as receipt_views

urlpatterns = [
    # Calendar Management (Phase 4)
    path("calendar/", views.AdminCalendarView.as_view(), name="admin-calendar"),
    path("calendar/blocks/", views.AdminBlockedDateListView.as_view(), name="admin-calendar-blocks"),
    path("calendar/block/", views.AdminBlockDateView.as_view(), name="admin-calendar-block"),
    path("calendar/block/<int:pk>/", views.AdminUnblockDateView.as_view(), name="admin-calendar-unblock"),

    # Booking Management (Phase 5)
    path("bookings/", views.AdminBookingsListView.as_view(), name="admin-bookings-list"),
    path("bookings/pending-summary/", views.AdminPendingSummaryView.as_view(), name="admin-bookings-pending-summary"),
    path("bookings/<int:pk>/", views.AdminBookingDetailView.as_view(), name="admin-booking-detail"),
    path("bookings/<int:pk>/approve/", views.AdminApproveBookingView.as_view(), name="admin-booking-approve"),
    path("bookings/<int:pk>/reject/", views.AdminRejectBookingView.as_view(), name="admin-booking-reject"),
    path("bookings/<int:pk>/cancel/", views.AdminCancelBookingView.as_view(), name="admin-booking-cancel"),

    # Payment Management (Phase 6)
    path("payments/", payment_views.AdminPaymentsListView.as_view(), name="admin-payments-list"),
    path("payments/offline/", payment_views.AdminRecordOfflinePaymentView.as_view(), name="admin-payments-offline"),

    # Receipt Management (Phase 7)
    path("receipts/", receipt_views.AdminReceiptsListView.as_view(), name="admin-receipts-list"),
    path("receipts/<int:booking_id>/reprint/", receipt_views.AdminReprintReceiptView.as_view(), name="admin-receipt-reprint"),
]
