"""bookings/admin_urls.py – Admin calendar & booking management endpoints."""

from django.urls import path
from . import views
from . import admin_portal_views
from accounts import admin_views as account_admin_views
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

    # Dashboard, Users, Reports & Hall Settings (Phase 8)
    path("dashboard/", admin_portal_views.AdminDashboardView.as_view(), name="admin-dashboard"),
    path("users/", account_admin_views.AdminUsersListView.as_view(), name="admin-users-list"),
    path("users/<int:pk>/", account_admin_views.AdminUserDetailView.as_view(), name="admin-user-detail"),
    path("reports/", admin_portal_views.AdminReportView.as_view(), name="admin-reports"),
    path(
        "reports/export/<str:export_format>/",
        admin_portal_views.AdminReportExportView.as_view(),
        name="admin-reports-export",
    ),
    path("hall/", admin_portal_views.AdminHallSettingsView.as_view(), name="admin-hall-settings"),
    path("hall/images/", admin_portal_views.AdminHallImageUploadView.as_view(), name="admin-hall-image-upload"),
    path("hall/images/<int:pk>/", admin_portal_views.AdminHallImageDeleteView.as_view(), name="admin-hall-image-delete"),
    path("hall/images/<int:pk>/primary/", admin_portal_views.AdminHallImagePrimaryView.as_view(), name="admin-hall-image-primary"),
]
