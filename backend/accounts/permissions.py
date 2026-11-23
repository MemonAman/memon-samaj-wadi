"""
accounts/permissions.py
========================
Custom DRF permission classes for role-based access control.
"""

from rest_framework.permissions import BasePermission
from .models import UserRole


class IsAdminUser(BasePermission):
    """Allow access only to users with role=ADMIN."""
    message = "You do not have administrator privileges."

    def has_permission(self, request, view):
        return (
            request.user
            and request.user.is_authenticated
            and request.user.role == UserRole.ADMIN
        )


class IsCustomerUser(BasePermission):
    """Allow access only to users with role=CUSTOMER."""
    message = "This endpoint is for registered customers only."

    def has_permission(self, request, view):
        return (
            request.user
            and request.user.is_authenticated
            and request.user.role == UserRole.CUSTOMER
        )


class IsAdminOrCustomer(BasePermission):
    """Allow access to any authenticated user (admin or customer)."""
    message = "Authentication required."

    def has_permission(self, request, view):
        return request.user and request.user.is_authenticated

