/**
 * mobile/services/bookingService.ts
 * Customer Booking & Notification API calls (Phase 5).
 */

import api from "./api";

export type BookingStatus =
  | "PENDING"
  | "APPROVED"
  | "CONFIRMED"
  | "REJECTED"
  | "CANCELLED"
  | "EXPIRED";

export type PaymentStatus =
  | "UNPAID"
  | "PARTIALLY_PAID"
  | "PAID"
  | "REFUNDED"
  | "FAILED";

export type FunctionType =
  | "MARRIAGE"
  | "WEDDING_RECEPTION"
  | "ENGAGEMENT"
  | "FAMILY_FUNCTION"
  | "OTHER";

export const FUNCTION_TYPE_OPTIONS: Array<{ value: FunctionType; label: string }> = [
  { value: "MARRIAGE", label: "Marriage" },
  { value: "WEDDING_RECEPTION", label: "Wedding Reception" },
  { value: "ENGAGEMENT", label: "Engagement" },
  { value: "FAMILY_FUNCTION", label: "Family Function" },
  { value: "OTHER", label: "Other" },
];

export interface BookingItem {
  id: number;
  booking_reference: string;
  hall: number;
  hall_name: string;
  hall_address: string;
  booking_date: string;
  function_type: FunctionType;
  function_type_display: string;
  function_description: string;
  customer_name: string;
  customer_mobile: string;
  customer_email: string | null;
  customer_address: string;
  status: BookingStatus;
  status_display: string;
  payment_status: PaymentStatus;
  total_amount: string;
  advance_amount_required: string;
  amount_paid: string;
  balance_amount: string;
  is_advance_satisfied: boolean;
  is_fully_paid: boolean;
  rejection_reason: string;
  cancellation_reason: string;
  approved_by_name: string | null;
  approved_at: string | null;
  pending_expires_at: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  booking: number | null;
  booking_reference: string | null;
  notification_type: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export const bookingService = {
  async createBooking(payload: {
    booking_date: string;
    function_type: FunctionType;
    function_description?: string;
    customer_address?: string;
    full_name?: string;
  }): Promise<BookingItem> {
    const { data } = await api.post<{
      success: boolean;
      message: string;
      booking: BookingItem;
    }>("/bookings/", payload);
    return data.booking;
  },

  async getMyBookings(statusFilter?: string): Promise<BookingItem[]> {
    const params = statusFilter ? { status: statusFilter } : undefined;
    const { data } = await api.get<{
      success: boolean;
      count: number;
      bookings: BookingItem[];
    }>("/bookings/my/", { params });
    return data.bookings;
  },

  async getBookingDetail(id: number): Promise<BookingItem> {
    const { data } = await api.get<{ success: boolean; booking: BookingItem }>(
      `/bookings/${id}/`
    );
    return data.booking;
  },

  async cancelBooking(id: number, cancellation_reason = ""): Promise<BookingItem> {
    const { data } = await api.post<{ success: boolean; booking: BookingItem }>(
      `/bookings/${id}/cancel/`,
      { cancellation_reason }
    );
    return data.booking;
  },

  async getNotifications(): Promise<{
    unread_count: number;
    notifications: NotificationItem[];
  }> {
    const { data } = await api.get<{
      success: boolean;
      unread_count: number;
      notifications: NotificationItem[];
    }>("/notifications/");
    return {
      unread_count: data.unread_count,
      notifications: data.notifications,
    };
  },

  async markNotificationRead(id: number): Promise<void> {
    await api.post(`/notifications/${id}/read/`);
  },

  async markAllNotificationsRead(): Promise<void> {
    await api.post("/notifications/read-all/");
  },

  async registerPushToken(
    token: string,
    platform: string
  ): Promise<void> {
    await api.post("/notifications/push-token/", { token, platform });
  },

  async unregisterPushToken(token?: string): Promise<void> {
    await api.delete("/notifications/push-token/", {
      data: token ? { token } : undefined,
    });
  },
};
