/**
 * admin/src/services/reportService.ts
 * Reports & CSV/PDF Export API client (Phase 8).
 */

import api, { triggerBlobDownload } from "./api";

export type ReportPeriod = "daily" | "monthly" | "yearly" | "custom";

export interface ReportFilterParams {
  period: ReportPeriod;
  date?: string;
  month?: string;
  year?: string;
  start_date?: string;
  end_date?: string;
  status?: string;
}

export interface ReportPayload {
  period: ReportPeriod;
  period_label: string;
  start_date: string;
  end_date: string;
  status_filter: string;
  summary: {
    total_bookings: number;
    confirmed_bookings: number;
    pending_bookings: number;
    approved_bookings: number;
    cancelled_rejected_expired: number;
    booking_contract_value: string;
    paid_against_period_bookings: string;
    outstanding_on_period_bookings: string;
    collections_in_period_total: string;
    collections_online: string;
    collections_offline: string;
    transactions_count: number;
  };
  function_breakdown: Array<{
    function_type: string;
    count: number;
    collected: string;
  }>;
  bookings: Array<{
    id: number;
    booking_reference: string;
    booking_date: string;
    customer_name: string;
    customer_mobile: string;
    function_type_display: string;
    status: string;
    status_display: string;
    payment_status: string;
    total_amount: string;
    amount_paid: string;
    balance_amount: string;
    receipt_number: string;
  }>;
  payments: Array<{
    id: number;
    booking_reference: string;
    booking_date: string;
    customer_name: string;
    customer_mobile: string;
    payment_method: string;
    payment_method_display: string;
    amount: string;
    reference: string;
    received_by_name: string;
    created_at: string;
  }>;
}

export const reportService = {
  async getReport(params: ReportFilterParams): Promise<ReportPayload> {
    const { data } = await api.get<{ success: boolean; report: ReportPayload }>(
      "/admin/reports/",
      { params }
    );
    return data.report;
  },

  async exportReport(
    format: "csv" | "pdf",
    params: ReportFilterParams
  ): Promise<void> {
    const res = await api.get(`/admin/reports/export/${format}/`, {
      params,
      responseType: "blob",
    });
    const mime = format === "csv" ? "text/csv;charset=utf-8;" : "application/pdf";
    const filename = `MSW-Report-${params.period}.${format}`;
    triggerBlobDownload(res.data, mime, filename);
  },
};
