/**
 * admin/src/services/bookingService.ts
 * Admin Booking Management API client (Phase 5).
 */

import api from "./api";

export type BookingStatusType =
  | "PENDING"
  | "APPROVED"
  | "CONFIRMED"
  | "REJECTED"
  | "CANCELLED"
  | "EXPIRED";

export type PaymentStatusType =
  | "UNPAID"
  | "PARTIALLY_PAID"
  | "PAID"
  | "REFUNDED"
  | "FAILED";

export interface BookingRecord {
  id: number;
  booking_reference: string;
  hall: number;
  hall_name: string;
  hall_address: string;
  booking_date: string;
  function_type: string;
  function_type_display: string;
  function_description: string;
  customer_name: string;
  customer_mobile: string;
  customer_email: string | null;
  customer_address: string;
  status: BookingStatusType;
  status_display: string;
  payment_status: PaymentStatusType;
  total_amount: string;
  advance_amount_required: string;
  amount_paid: string;
  balance_amount: string;
  is_advance_satisfied: boolean;
  is_fully_paid: boolean;
  admin_notes: string;
  rejection_reason: string;
  cancellation_reason: string;
  approved_by_name: string | null;
  approved_at: string | null;
  rejected_by_name: string | null;
  rejected_at: string | null;
  cancelled_by_name: string | null;
  cancelled_at: string | null;
  pending_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PendingBookingPreview {
  id: number;
  booking_reference: string;
  booking_date: string;
  customer_name: string;
  customer_mobile: string;
  function_type_display: string;
  created_at: string;
}

export const bookingService = {
  async getPendingSummary(): Promise<{
    pending_count: number;
    latest_pending: PendingBookingPreview | null;
  }> {
    const { data } = await api.get<{
      success: boolean;
      pending_count: number;
      latest_pending: PendingBookingPreview | null;
    }>("/admin/bookings/pending-summary/");
    return {
      pending_count: data.pending_count,
      latest_pending: data.latest_pending,
    };
  },

  async listBookings(params?: {
    status?: string;
    search?: string;
    date?: string;
  }): Promise<BookingRecord[]> {
    const { data } = await api.get<{
      success: boolean;
      count: number;
      bookings: BookingRecord[];
    }>("/admin/bookings/", { params });
    return data.bookings;
  },

  async getBookingDetail(id: number): Promise<BookingRecord> {
    const { data } = await api.get<{ success: boolean; booking: BookingRecord }>(
      `/admin/bookings/${id}/`
    );
    return data.booking;
  },

  async approveBooking(id: number, admin_notes = ""): Promise<BookingRecord> {
    const { data } = await api.post<{ success: boolean; booking: BookingRecord }>(
      `/admin/bookings/${id}/approve/`,
      { admin_notes }
    );
    return data.booking;
  },

  async rejectBooking(
    id: number,
    rejection_reason: string,
    admin_notes = ""
  ): Promise<BookingRecord> {
    const { data } = await api.post<{ success: boolean; booking: BookingRecord }>(
      `/admin/bookings/${id}/reject/`,
      { rejection_reason, admin_notes }
    );
    return data.booking;
  },

  async cancelBooking(
    id: number,
    cancellation_reason: string,
    admin_notes = ""
  ): Promise<BookingRecord> {
    const { data } = await api.post<{ success: boolean; booking: BookingRecord }>(
      `/admin/bookings/${id}/cancel/`,
      { cancellation_reason, admin_notes }
    );
    return data.booking;
  },
};
