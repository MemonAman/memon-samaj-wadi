/**
 * admin/src/services/paymentService.ts
 * Admin Payment Management API calls (Phase 6).
 */

import api from "./api";

export interface PaymentRecord {
  id: number;
  booking: number;
  booking_reference: string;
  booking_date: string;
  customer_name: string;
  customer_mobile: string;
  payment_method: "ONLINE" | "OFFLINE";
  payment_method_display: string;
  payment_status: "PENDING" | "SUCCESS" | "FAILED" | "REFUNDED";
  payment_status_display: string;
  amount: string;
  razorpay_order_id: string;
  razorpay_payment_id: string;
  payment_reference: string;
  received_by_name: string | null;
  payment_date: string | null;
  notes: string;
  created_at: string;
}

export interface AdminPaymentsResponse {
  success: boolean;
  summary: {
    total_collected: string;
    online_collected: string;
    offline_collected: string;
  };
  count: number;
  payments: PaymentRecord[];
}

export const paymentService = {
  async listAdminPayments(params?: {
    method?: string;
    status?: string;
    search?: string;
  }): Promise<AdminPaymentsResponse> {
    const { data } = await api.get<AdminPaymentsResponse>("/admin/payments/", {
      params,
    });
    return data;
  },

  async getBookingPayments(bookingId: number): Promise<PaymentRecord[]> {
    const { data } = await api.get<{
      success: boolean;
      payments: PaymentRecord[];
    }>(`/payments/${bookingId}/`);
    return data.payments;
  },

  async recordOfflinePayment(payload: {
    booking_id: number;
    amount: string;
    payment_date: string;
    payment_reference: string;
    notes?: string;
  }) {
    const { data } = await api.post("/admin/payments/offline/", payload);
    return data;
  },

  async syncPaymentStatus(paymentId: number): Promise<{
    success: boolean;
    message: string;
    booking_confirmed: boolean;
  }> {
    const { data } = await api.post(`/payments/${paymentId}/sync/`);
    return data;
  },
};
