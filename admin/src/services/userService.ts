/**
 * admin/src/services/userService.ts
 * Admin User Management API client (Phase 8).
 */

import api from "./api";
import type { BookingRecord } from "./bookingService";

export interface AdminUserItem {
  id: number;
  full_name: string;
  mobile_number: string;
  email: string;
  address: string;
  role: "CUSTOMER" | "ADMIN";
  is_active: boolean;
  created_at: string;
  last_login: string | null;
  bookings_count: number;
  confirmed_count: number;
  total_spent: string;
  last_booking_date: string | null;
}

export const userService = {
  async listUsers(params?: {
    search?: string;
    role?: string;
    is_active?: string;
  }): Promise<AdminUserItem[]> {
    const { data } = await api.get<{
      success: boolean;
      count: number;
      users: AdminUserItem[];
    }>("/admin/users/", { params });
    return data.users;
  },

  async getUserDetail(userId: number): Promise<{
    user: AdminUserItem;
    bookings: BookingRecord[];
  }> {
    const { data } = await api.get<{
      success: boolean;
      user: AdminUserItem;
      bookings: BookingRecord[];
    }>(`/admin/users/${userId}/`);
    return { user: data.user, bookings: data.bookings };
  },

  async setUserActive(
    userId: number,
    is_active: boolean,
    reason = ""
  ): Promise<{ message: string; user: AdminUserItem }> {
    const { data } = await api.patch<{
      success: boolean;
      message: string;
      user: AdminUserItem;
    }>(`/admin/users/${userId}/`, { is_active, reason });
    return { message: data.message, user: data.user };
  },
};
