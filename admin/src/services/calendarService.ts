/**
 * admin/src/services/calendarService.ts
 * Admin Calendar Management API calls (Phase 4).
 */

import api from "./api";

export type AdminDayStatus =
  | "AVAILABLE"
  | "PENDING"
  | "APPROVED"
  | "CONFIRMED"
  | "BLOCKED"
  | "PAST";

export interface AdminDayBooking {
  id: number;
  booking_reference: string;
  status: string;
  status_display: string;
  customer_name: string;
  customer_mobile: string;
  function_type: string;
  pending_expires_at: string | null;
}

export interface AdminDayBlocked {
  id: number;
  reason: string;
  blocked_by: string;
  created_at: string;
}

export interface CancelledHistoryItem {
  id: number;
  booking_reference: string;
  status: string;
  customer_name: string;
  customer_mobile: string;
  function_type: string;
}

export interface AdminCalendarDay {
  date: string;
  day: number;
  weekday: string;
  is_past: boolean;
  status: AdminDayStatus;
  booking: AdminDayBooking | null;
  blocked: AdminDayBlocked | null;
  cancelled_history: CancelledHistoryItem[];
}

export interface AdminCalendarResponse {
  success: boolean;
  month: string;
  year: number;
  month_number: number;
  month_name: string;
  timezone: string;
  today: string;
  hall: { id: number; name: string };
  summary: {
    available: number;
    pending: number;
    approved: number;
    confirmed: number;
    blocked: number;
    past: number;
    cancelled_dates: number;
  };
  days: AdminCalendarDay[];
}

export interface BlockedDateRecord {
  id: number;
  hall: number;
  hall_name: string;
  blocked_date: string;
  reason: string;
  blocked_by_name: string;
  is_active: boolean;
  created_at: string;
}

export const calendarService = {
  async getAdminCalendar(month: string): Promise<AdminCalendarResponse> {
    const { data } = await api.get<AdminCalendarResponse>("/admin/calendar/", {
      params: { month },
    });
    return data;
  },

  async getBlockedDates(): Promise<BlockedDateRecord[]> {
    const { data } = await api.get<{ success: boolean; blocks: BlockedDateRecord[] }>(
      "/admin/calendar/blocks/"
    );
    return data.blocks;
  },

  async blockDate(date: string, reason: string): Promise<BlockedDateRecord> {
    const { data } = await api.post<{
      success: boolean;
      message: string;
      block: BlockedDateRecord;
    }>("/admin/calendar/block/", { date, reason });
    return data.block;
  },

  async unblockDate(blockId: number): Promise<void> {
    await api.delete(`/admin/calendar/block/${blockId}/`);
  },
};
