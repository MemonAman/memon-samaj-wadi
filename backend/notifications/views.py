"""notifications/views.py – In-app customer notification endpoints."""

from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Notification
from .serializers import NotificationSerializer, PushTokenSerializer
from .services import deactivate_push_token, register_push_token


class NotificationListView(APIView):
    """GET /api/notifications/ – List authenticated user's notifications."""
    permission_classes = [IsAuthenticated]

    def get(self, request):
        qs = Notification.objects.filter(user=request.user).select_related("booking").order_by("-created_at")[:50]
        unread_count = Notification.objects.filter(user=request.user, is_read=False).count()
        return Response({
            "success": True,
            "unread_count": unread_count,
            "notifications": NotificationSerializer(qs, many=True).data,
        })


class MarkNotificationReadView(APIView):
    """POST /api/notifications/<id>/read/"""
    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        try:
            notif = Notification.objects.get(pk=pk, user=request.user)
        except Notification.DoesNotExist:
            return Response(
                {
                    "success": False,
                    "error": {"code": "NOT_FOUND", "message": "Notification not found."},
                },
                status=status.HTTP_404_NOT_FOUND,
            )
        notif.mark_as_read()
        return Response({"success": True})


class MarkAllNotificationsReadView(APIView):
    """POST /api/notifications/read-all/"""
    permission_classes = [IsAuthenticated]

    def post(self, request):
        Notification.objects.filter(user=request.user, is_read=False).update(is_read=True)
        return Response({"success": True})


class PushTokenView(APIView):
    """
    POST   /api/notifications/push-token/ – Register or refresh Expo push token.
    DELETE /api/notifications/push-token/ – Deactivate push token(s) on logout.
    """
    permission_classes = [IsAuthenticated]

    def post(self, request):
        serializer = PushTokenSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(
                {
                    "success": False,
                    "error": {
                        "code": "VALIDATION_ERROR",
                        "message": "Invalid push token payload.",
                        "details": serializer.errors,
                    },
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        obj = register_push_token(
            user=request.user,
            token=serializer.validated_data["token"],
            platform=serializer.validated_data.get("platform", "android"),
        )
        return Response({
            "success": True,
            "push_token_id": obj.id,
            "platform": obj.platform,
        })

    def delete(self, request):
        token = (request.data.get("token") or request.query_params.get("token") or "").strip() or None
        deactivated = deactivate_push_token(user=request.user, token=token)
        return Response({"success": True, "deactivated": deactivated})
