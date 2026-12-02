/**
 * admin/src/services/hallSettingsService.ts
 * Admin Hall Settings & Gallery Photo management API client (Phase 8).
 */

import api from "./api";

export interface HallImageRecord {
  id: number;
  image_url: string;
  caption: string;
  is_primary: boolean;
  display_order: number;
}

export interface HallSettingsRecord {
  id: number;
  name: string;
  address: string;
  description: string;
  capacity: number;
  booking_price: string;
  advance_amount: string;
  confirmation_policy: "ADVANCE" | "FULL";
  pending_expiry_hours: number;
  payment_rules: string;
  cancellation_rules: string;
  contact_phone: string;
  contact_email: string | null;
  samaj_logo_url: string | null;
  images: HallImageRecord[];
  is_active: boolean;
  updated_at: string;
}

export const hallSettingsService = {
  async getHallSettings(): Promise<HallSettingsRecord> {
    const { data } = await api.get<{ success: boolean; hall: HallSettingsRecord }>(
      "/admin/hall/"
    );
    return data.hall;
  },

  async updateHallSettings(payload: {
    name: string;
    address: string;
    description: string;
    capacity: number;
    booking_price: string;
    advance_amount: string;
    confirmation_policy: "ADVANCE" | "FULL";
    pending_expiry_hours: number;
    payment_rules: string;
    cancellation_rules: string;
    contact_phone: string;
    contact_email: string;
    logoFile?: File | null;
    removeLogo?: boolean;
  }): Promise<{ message: string; hall: HallSettingsRecord }> {
    const form = new FormData();
    form.append("name", payload.name);
    form.append("address", payload.address);
    form.append("description", payload.description);
    form.append("capacity", String(payload.capacity));
    form.append("booking_price", payload.booking_price);
    form.append("advance_amount", payload.advance_amount);
    form.append("confirmation_policy", payload.confirmation_policy);
    form.append("pending_expiry_hours", String(payload.pending_expiry_hours));
    form.append("payment_rules", payload.payment_rules);
    form.append("cancellation_rules", payload.cancellation_rules);
    form.append("contact_phone", payload.contact_phone);
    form.append("contact_email", payload.contact_email);

    if (payload.removeLogo) {
      form.append("remove_logo", "true");
    }
    if (payload.logoFile) {
      form.append("samaj_logo", payload.logoFile);
    }

    const { data } = await api.patch<{
      success: boolean;
      message: string;
      hall: HallSettingsRecord;
    }>("/admin/hall/", form);
    return { message: data.message, hall: data.hall };
  },

  async uploadGalleryImage(
    file: File,
    caption: string,
    isPrimary: boolean
  ): Promise<{ message: string; image: HallImageRecord }> {
    const form = new FormData();
    form.append("image", file);
    form.append("caption", caption);
    form.append("is_primary", isPrimary ? "true" : "false");

    const { data } = await api.post<{
      success: boolean;
      message: string;
      image: HallImageRecord;
    }>("/admin/hall/images/", form);
    return { message: data.message, image: data.image };
  },

  async deleteGalleryImage(imageId: number): Promise<void> {
    await api.delete(`/admin/hall/images/${imageId}/`);
  },

  async setPrimaryGalleryImage(imageId: number): Promise<void> {
    await api.patch(`/admin/hall/images/${imageId}/primary/`);
  },
};
