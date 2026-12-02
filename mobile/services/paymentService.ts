/**
 * mobile/services/paymentService.ts
 * Payment history, Razorpay order creation, and backend signature verification (Phase 6).
 */

import api from "./api";

export interface PaymentRecordItem {
  id: number;
  booking: number;
  booking_reference: string;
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

export interface BookingPaymentSummary {
  booking_id: number;
  booking_reference: string;
  booking_status: string;
  payment_status: string;
  confirmation_policy: "ADVANCE" | "FULL";
  total_amount: string;
  advance_amount_required: string;
  amount_paid: string;
  balance_amount: string;
  is_advance_satisfied: boolean;
  is_fully_paid: boolean;
}

export interface RazorpayCheckoutPayload {
  key_id: string;
  order_id: string;
  amount_paise: number;
  amount_inr: string;
  currency: string;
  name: string;
  description: string;
  prefill: {
    name: string;
    contact: string;
    email: string;
  };
}

export const paymentService = {
  async getBookingPayments(bookingId: number): Promise<{
    razorpay_enabled: boolean;
    summary: BookingPaymentSummary;
    payments: PaymentRecordItem[];
  }> {
    const { data } = await api.get<{
      success: boolean;
      razorpay_enabled: boolean;
      summary: BookingPaymentSummary;
      payments: PaymentRecordItem[];
    }>(`/payments/${bookingId}/`);
    return {
      razorpay_enabled: data.razorpay_enabled,
      summary: data.summary,
      payments: data.payments,
    };
  },

  async createOrder(
    bookingId: number,
    amount: string
  ): Promise<{ razorpay: RazorpayCheckoutPayload }> {
    const { data } = await api.post<{
      success: boolean;
      razorpay: RazorpayCheckoutPayload;
    }>("/payments/create-order/", {
      booking_id: bookingId,
      amount,
    });
    return { razorpay: data.razorpay };
  },

  async verifyPayment(payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }) {
    const { data } = await api.post<{
      success: boolean;
      message: string;
      booking_confirmed: boolean;
    }>("/payments/verify/", payload);
    return data;
  },

  async syncPaymentStatus(paymentId: number) {
    const { data } = await api.post<{
      success: boolean;
      message: string;
      booking_confirmed: boolean;
    }>(`/payments/${paymentId}/sync/`);
    return data;
  },
};
