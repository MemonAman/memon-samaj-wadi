"""notifications/urls.py – Notification endpoints."""

from django.urls import path
from . import views

urlpatterns = [
    path("", views.NotificationListView.as_view(), name="notifications-list"),
    path("<int:pk>/read/", views.MarkNotificationReadView.as_view(), name="notification-read"),
    path("read-all/", views.MarkAllNotificationsReadView.as_view(), name="notifications-read-all"),
    path("push-token/", views.PushTokenView.as_view(), name="notifications-push-token"),
]
