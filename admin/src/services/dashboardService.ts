/**
 * admin/src/services/dashboardService.ts
 * Live Dashboard KPIs, Monthly Booking & Revenue charts, upcoming events & activity feed.
 */

import api from "./api";

export interface DashboardKPIs {
  total_bookings: number;
  pending_count: number;
  approved_count: number;
  confirmed_count: number;
  cancelled_or_rejected_count: number;
  expiring_soon_count: number;
  total_collected: string;
  online_collected: string;
  offline_collected: string;
  this_month_revenue: string;
  this_month_bookings: number;
  outstanding_balance: string;
  total_receipts: number;
  registered_customers: number;
}

export interface MonthlyChartPoint {
  month: string;
  label: string;
  short_label: string;
  bookings_total: number;
  confirmed_count: number;
  revenue_total: string;
  online_revenue: string;
  offline_revenue: string;
}

export interface UpcomingEventItem {
  id: number;
  booking_reference: string;
  booking_date: string;
  customer_name: string;
  customer_mobile: string;
  function_type_display: string;
  amount_paid: string;
  balance_amount: string;
  payment_status: string;
}

export interface AuditActivityItem {
  id: number;
  action: string;
  action_display: string;
  entity_type: string;
  entity_id: string;
  description: string;
  actor_name: string;
  created_at: string;
}

export interface DashboardResponse {
  success: boolean;
  as_of_date: string;
  hall: {
    id: number;
    name: string;
    capacity: number;
    booking_price: string;
    advance_amount: string;
    confirmation_policy: string;
  } | null;
  kpis: DashboardKPIs;
  status_breakdown: Record<string, number>;
  monthly_series: MonthlyChartPoint[];
  upcoming_confirmed: UpcomingEventItem[];
  recent_activity: AuditActivityItem[];
}

export const dashboardService = {
  async getDashboard(months = 6): Promise<DashboardResponse> {
    const { data } = await api.get<DashboardResponse>("/admin/dashboard/", {
      params: { months },
    });
    return data;
  },
};
