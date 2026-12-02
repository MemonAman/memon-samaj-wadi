/**
 * admin/src/services/receiptService.ts
 * Official Pavti (Receipt) & QR Verification API client (Phase 7).
 */

import api from "./api";

export interface ReceiptReprintItem {
  id: number;
  reprinted_by_name: string;
  reason: string;
  reprinted_at: string;
}

export interface ReceiptRecord {
  id: number;
  booking_id: number;
  booking_reference: string;
  booking_date: string;
  booking_status: string;
  function_type_display: string;
  hall_name: string;
  customer_name: string;
  customer_mobile: string;
  total_amount: string;
  amount_paid: string;
  balance_amount: string;
  payment_status: string;
  receipt_number: string;
  qr_verification_code: string;
  verify_url: string;
  qr_image_base64: string;
  download_path: string;
  issued_at: string;
  reprint_count: number;
  reprints: ReceiptReprintItem[];
}

export interface ConfirmedMissingReceipt {
  booking_id: number;
  booking_reference: string;
  booking_date: string;
  customer_name: string;
  customer_mobile: string;
}

export interface PublicVerifyResponse {
  success: boolean;
  valid: boolean;
  message: string;
  receipt?: {
    receipt_number: string;
    booking_reference: string;
    booking_date: string;
    hall_name: string;
    booking_status: string;
    booking_status_display: string;
    issued_at: string;
  };
}

export const receiptService = {
  async listAdminReceipts(search?: string): Promise<{
    receipts: ReceiptRecord[];
    confirmed_without_receipt: ConfirmedMissingReceipt[];
  }> {
    const { data } = await api.get<{
      success: boolean;
      receipts: ReceiptRecord[];
      confirmed_without_receipt: ConfirmedMissingReceipt[];
    }>("/admin/receipts/", {
      params: search ? { search } : undefined,
    });
    return {
      receipts: data.receipts,
      confirmed_without_receipt: data.confirmed_without_receipt,
    };
  },

  async reprintOrGenerate(
    bookingId: number,
    reason = ""
  ): Promise<{ message: string; receipt: ReceiptRecord }> {
    const { data } = await api.post<{
      success: boolean;
      message: string;
      receipt: ReceiptRecord;
    }>(`/admin/receipts/${bookingId}/reprint/`, { reason });
    return { message: data.message, receipt: data.receipt };
  },

  async downloadPdf(bookingId: number, filename: string): Promise<void> {
    const res = await api.get(`/receipts/${bookingId}/download/`, {
      responseType: "blob",
    });
    const blob = new Blob([res.data], { type: "application/pdf" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  async verifyPublic(code: string): Promise<PublicVerifyResponse> {
    const { data } = await api.get<PublicVerifyResponse>(
      `/receipts/verify/${encodeURIComponent(code)}/`
    );
    return data;
  },
};
