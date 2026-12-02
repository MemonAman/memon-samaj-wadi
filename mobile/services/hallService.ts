/**
 * mobile/services/hallService.ts
 * Hall info & monthly availability calendar API calls (Phase 4).
 */

import api from "./api";

export interface HallImage {
  id: number;
  image_url: string;
  caption: string;
  is_primary: boolean;
  display_order: number;
}

export interface HallDetails {
  id: number;
  name: string;
  address: string;
  description: string;
  capacity: number;
  booking_price: string;
  advance_amount: string;
  pending_expiry_hours: number;
  payment_rules: string;
  cancellation_rules: string;
  contact_phone: string;
  contact_email: string | null;
  samaj_logo_url: string | null;
  images: HallImage[];
  is_active: boolean;
  updated_at: string;
}

export type DayAvailabilityStatus =
  | "AVAILABLE"
  | "PENDING"
  | "CONFIRMED"
  | "BLOCKED"
  | "PAST";

export interface CalendarDayItem {
  date: string;
  day: number;
  weekday: string;
  status: DayAvailabilityStatus;
  is_selectable: boolean;
  label: string;
}

export interface AvailabilityResponse {
  success: boolean;
  month: string;
  year: number;
  month_number: number;
  month_name: string;
  timezone: string;
  today: string;
  hall: {
    id: number;
    name: string;
    booking_price: string;
    advance_amount: string;
    pending_expiry_hours: number;
  };
  summary: {
    available: number;
    pending: number;
    confirmed: number;
    blocked: number;
    past: number;
  };
  days: CalendarDayItem[];
}

export const hallService = {
  async getHallDetails(): Promise<HallDetails> {
    const { data } = await api.get<{ success: boolean; hall: HallDetails }>("/hall/");
    return data.hall;
  },

  async getAvailability(month: string): Promise<AvailabilityResponse> {
    const { data } = await api.get<AvailabilityResponse>("/hall/availability/", {
      params: { month },
    });
    return data;
  },
};
