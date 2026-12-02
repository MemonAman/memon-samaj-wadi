/**
 * mobile/services/receiptService.ts
 * Official Digital Pavti (Receipt) API, PDF download & WhatsApp sharing (Phase 7).
 */

import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import api, { secureStorage } from "./api";
import { API_BASE_URL } from "../constants/config";

export interface ReceiptItem {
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
}

export const receiptService = {
  async getReceipt(bookingId: number): Promise<ReceiptItem> {
    const { data } = await api.get<{ success: boolean; receipt: ReceiptItem }>(
      `/receipts/${bookingId}/`
    );
    return data.receipt;
  },

  async downloadPavtiPdf(
    bookingId: number,
    receiptNumber: string
  ): Promise<File> {
    // Ensure access token is fresh before direct binary file download
    await api.get(`/receipts/${bookingId}/`);
    const token = await secureStorage.getAccessToken();
    const url = `${API_BASE_URL}/receipts/${bookingId}/download/`;
    const destination = new File(Paths.cache, `${receiptNumber}.pdf`);

    return File.downloadFileAsync(url, destination, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      idempotent: true,
    });
  },

  async sharePdf(file: File, receiptNumber: string): Promise<void> {
    const canShare = await Sharing.isAvailableAsync();
    if (!canShare) {
      throw new Error("Sharing is not available on this device.");
    }
    await Sharing.shareAsync(file.uri, {
      mimeType: "application/pdf",
      UTI: "com.adobe.pdf",
      dialogTitle: `Share Official Pavti (${receiptNumber})`,
    });
  },
};
