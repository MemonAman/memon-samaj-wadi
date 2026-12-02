/**
 * admin/src/pages/DashboardPage.tsx
 * Phase 8 Live Operations & Financial Dashboard:
 * - Real-time KPI cards from PostgreSQL
 * - Interactive Monthly Booking & Revenue charts (Online vs Offline)
 * - Upcoming Confirmed Events & Recent Audit Activity feed
 */

import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { dashboardService } from "../services/dashboardService";
import type { DashboardResponse, MonthlyChartPoint } from "../services/dashboardService";
import { extractApiError } from "../services/api";

function formatInr(amountStr: string | number): string {
  const num = Number(amountStr) || 0;
  return `₹${num.toLocaleString("en-IN")}`;
}

function formatCompactInr(amountStr: string): string {
  const num = Number(amountStr) || 0;
  if (num >= 100000) return `₹${(num / 100000).toFixed(1)}L`;
  if (num >= 1000) return `₹${(num / 1000).toFixed(1)}k`;
  return `₹${num.toFixed(0)}`;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [monthsWindow, setMonthsWindow] = useState<6 | 12>(6);
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [focusedMonth, setFocusedMonth] = useState<MonthlyChartPoint | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await dashboardService.getDashboard(monthsWindow);
      setData(res);
      if (res.monthly_series.length > 0) {
        setFocusedMonth(res.monthly_series[res.monthly_series.length - 1]);
      }
    } catch (err) {
      setError(extractApiError(err, "Failed to load dashboard metrics."));
    } finally {
      setLoading(false);
    }
  }, [monthsWindow]);

  useEffect(() => {
    loadDashboard();
    const handleRefresh = () => {
      loadDashboard();
    };
    window.addEventListener("msw:bookings-updated", handleRefresh);
    return () => {
      window.removeEventListener("msw:bookings-updated", handleRefresh);
    };
  }, [loadDashboard]);

  const kpis = data?.kpis;
  const series = data?.monthly_series ?? [];
  const maxRevenue = Math.max(
    1,
    ...series.map((m) => Number(m.revenue_total) || 0)
  );
  const maxBookings = Math.max(
    1,
    ...series.map((m) => Math.max(m.bookings_total, m.confirmed_count))
  );

  return (
    <div>
      <section className="welcome-banner">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <div>
            <h2>Assalamu Alaikum, {user?.full_name}</h2>
            <p>
              {data?.hall?.name || "Memon Samaj Wadi"} &bull; Live metrics as of{" "}
              {data?.as_of_date || "Today (IST)"}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ color: "#ffffff", borderColor: "rgba(255,255,255,0.4)" }}
              onClick={loadDashboard}
              disabled={loading}
            >
              {loading ? "Refreshing..." : "Refresh Live Data"}
            </button>
          </div>
        </div>
      </section>

      {error && <div className="alert alert-error">{error}</div>}

      {/* Live KPI Cards */}
      <section className="kpi-grid-6">
        <div className="kpi-card kpi-card-highlight">
          <div>
            <div className="info-card-label">Pending Approval</div>
            <div className="kpi-number">{kpis ? kpis.pending_count : "—"}</div>
            <div className="kpi-sub">
              {kpis && kpis.expiring_soon_count > 0
                ? `${kpis.expiring_soon_count} expiring within 6 hours`
                : `${kpis?.approved_count ?? 0} approved awaiting payment`}
            </div>
          </div>
          <Link to="/bookings" className="kpi-link">
            Review Bookings &rarr;
          </Link>
        </div>

        <div className="kpi-card">
          <div>
            <div className="info-card-label">Confirmed Bookings</div>
            <div className="kpi-number">{kpis ? kpis.confirmed_count : "—"}</div>
            <div className="kpi-sub">
              {kpis?.this_month_bookings ?? 0} active event(s) this month &bull;{" "}
              {kpis?.total_bookings ?? 0} total
            </div>
          </div>
          <Link to="/calendar" className="kpi-link">
            View Hall Calendar &rarr;
          </Link>
        </div>

        <div className="kpi-card">
          <div>
            <div className="info-card-label">This Month Revenue</div>
            <div className="kpi-number">
              {kpis ? formatInr(kpis.this_month_revenue) : "—"}
            </div>
            <div className="kpi-sub">
              Total collected: {kpis ? formatInr(kpis.total_collected) : "₹0"}
            </div>
          </div>
          <Link to="/reports" className="kpi-link">
            Open Reports &rarr;
          </Link>
        </div>

        <div className="kpi-card">
          <div>
            <div className="info-card-label">Online vs Offline Cash</div>
            <div className="kpi-number" style={{ fontSize: "1.15rem" }}>
              {kpis ? formatInr(kpis.online_collected) : "—"} /{" "}
              {kpis ? formatInr(kpis.offline_collected) : "—"}
            </div>
            <div className="kpi-sub">
              Outstanding due: {kpis ? formatInr(kpis.outstanding_balance) : "₹0"}
            </div>
          </div>
          <Link to="/payments" className="kpi-link">
            Manage Payments &rarr;
          </Link>
        </div>

        <div className="kpi-card">
          <div>
            <div className="info-card-label">Issued Pavtis &amp; Users</div>
            <div className="kpi-number">
              {kpis ? `${kpis.total_receipts} / ${kpis.registered_customers}` : "—"}
            </div>
            <div className="kpi-sub">
              Official receipts issued &bull; Registered customers
            </div>
          </div>
          <Link to="/receipts" className="kpi-link">
            Receipts &amp; Users &rarr;
          </Link>
        </div>
      </section>

      {/* Monthly Charts Section */}
      <section className="card" style={{ marginBottom: 24 }}>
        <div className="chart-header">
          <div>
            <h3 style={{ fontSize: "1.05rem", fontWeight: 700 }}>
              Monthly Revenue &amp; Booking Trends
            </h3>
            <p className="form-hint">
              Click or hover any month column to inspect Online vs Offline collections and confirmations.
            </p>
          </div>
          <div className="tab-pills">
            <button
              type="button"
              className={`tab-pill ${monthsWindow === 6 ? "active" : ""}`}
              onClick={() => setMonthsWindow(6)}
            >
              Last 6 Months
            </button>
            <button
              type="button"
              className={`tab-pill ${monthsWindow === 12 ? "active" : ""}`}
              onClick={() => setMonthsWindow(12)}
            >
              Last 12 Months
            </button>
          </div>
        </div>

        <div className="dashboard-split-grid" style={{ marginBottom: 0 }}>
          {/* Revenue Chart */}
          <div
            style={{
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-md)",
              padding: 16,
            }}
          >
            <div className="chart-header" style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: "0.92rem" }}>Monthly Revenue (INR)</strong>
              <div className="chart-legend">
                <span>
                  <span
                    className="legend-dot"
                    style={{ background: "var(--color-primary)" }}
                  />
                  Online
                </span>
                <span>
                  <span
                    className="legend-dot"
                    style={{ background: "var(--color-gold)" }}
                  />
                  Offline Cash
                </span>
              </div>
            </div>

            <div className="bar-chart-wrap">
              {series.map((pt) => {
                const onlineVal = Number(pt.online_revenue) || 0;
                const offlineVal = Number(pt.offline_revenue) || 0;
                const onlinePct = (onlineVal / maxRevenue) * 100;
                const offlinePct = (offlineVal / maxRevenue) * 100;
                return (
                  <div
                    key={`rev-${pt.month}`}
                    className="bar-col"
                    onMouseEnter={() => setFocusedMonth(pt)}
                    onClick={() => setFocusedMonth(pt)}
                    title={`${pt.label}: ${formatInr(pt.revenue_total)}`}
                  >
                    <div className="bar-value-top">
                      {formatCompactInr(pt.revenue_total)}
                    </div>
                    <div className="bar-stack-track">
                      <div
                        className="bar-seg-offline"
                        style={{ height: `${offlinePct}%` }}
                      />
                      <div
                        className="bar-seg-online"
                        style={{ height: `${onlinePct}%` }}
                      />
                    </div>
                    <div className="bar-label">{pt.short_label}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bookings Chart */}
          <div
            style={{
              border: "1px solid var(--color-border)",
              borderRadius: "var(--radius-md)",
              padding: 16,
            }}
          >
            <div className="chart-header" style={{ marginBottom: 8 }}>
              <strong style={{ fontSize: "0.92rem" }}>Monthly Bookings Count</strong>
              <div className="chart-legend">
                <span>
                  <span
                    className="legend-dot"
                    style={{ background: "var(--color-border-strong)" }}
                  />
                  Requests
                </span>
                <span>
                  <span
                    className="legend-dot"
                    style={{ background: "var(--color-success)" }}
                  />
                  Confirmed
                </span>
              </div>
            </div>

            <div className="bar-chart-wrap">
              {series.map((pt) => {
                const totalPct = (pt.bookings_total / maxBookings) * 100;
                const confPct = (pt.confirmed_count / maxBookings) * 100;
                return (
                  <div
                    key={`bk-${pt.month}`}
                    className="bar-col"
                    onMouseEnter={() => setFocusedMonth(pt)}
                    onClick={() => setFocusedMonth(pt)}
                    title={`${pt.label}: ${pt.bookings_total} requests, ${pt.confirmed_count} confirmed`}
                  >
                    <div className="bar-value-top">
                      {pt.confirmed_count}/{pt.bookings_total}
                    </div>
                    <div className="bar-pair-track">
                      <div
                        className="bar-pair-single"
                        style={{
                          height: `${Math.max(pt.bookings_total > 0 ? 6 : 0, totalPct)}%`,
                          background: "var(--color-border-strong)",
                        }}
                      />
                      <div
                        className="bar-pair-single"
                        style={{
                          height: `${Math.max(pt.confirmed_count > 0 ? 6 : 0, confPct)}%`,
                          background: "var(--color-success)",
                        }}
                      />
                    </div>
                    <div className="bar-label">{pt.short_label}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {focusedMonth && (
          <div className="chart-focus-strip">
            <span>
              <strong>{focusedMonth.label}:</strong> {focusedMonth.bookings_total}{" "}
              booking request(s) ({focusedMonth.confirmed_count} confirmed)
            </span>
            <span>
              Revenue: <strong>{formatInr(focusedMonth.revenue_total)}</strong>{" "}
              (Online {formatInr(focusedMonth.online_revenue)} &bull; Cash{" "}
              {formatInr(focusedMonth.offline_revenue)})
            </span>
          </div>
        )}
      </section>

      {/* Upcoming Confirmed Events & Recent Audit Feed */}
      <section className="dashboard-split-grid">
        <div className="card">
          <div className="chart-header">
            <h3 style={{ fontSize: "1.02rem", fontWeight: 700 }}>
              Upcoming Confirmed Events
            </h3>
            <Link to="/bookings" className="kpi-link" style={{ marginTop: 0 }}>
              All Bookings &rarr;
            </Link>
          </div>

          {!data || data.upcoming_confirmed.length === 0 ? (
            <p className="form-hint">No upcoming confirmed events scheduled yet.</p>
          ) : (
            <div className="blocks-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Event Date</th>
                    <th>Ref &amp; Function</th>
                    <th>Customer</th>
                    <th>Paid / Due</th>
                  </tr>
                </thead>
                <tbody>
                  {data.upcoming_confirmed.map((ev) => (
                    <tr key={ev.id}>
                      <td>
                        <strong>{ev.booking_date}</strong>
                      </td>
                      <td>
                        <div>{ev.booking_reference}</div>
                        <div className="form-hint">{ev.function_type_display}</div>
                      </td>
                      <td>
                        <div>{ev.customer_name}</div>
                        <div className="form-hint">{ev.customer_mobile}</div>
                      </td>
                      <td>
                        <div>{formatInr(ev.amount_paid)}</div>
                        {Number(ev.balance_amount) > 0 && (
                          <div className="form-hint" style={{ color: "var(--color-warning)" }}>
                            Due: {formatInr(ev.balance_amount)}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <div className="chart-header">
            <h3 style={{ fontSize: "1.02rem", fontWeight: 700 }}>
              Recent Committee &amp; System Activity
            </h3>
            <Link to="/settings" className="kpi-link" style={{ marginTop: 0 }}>
              Hall Settings &rarr;
            </Link>
          </div>

          {!data || data.recent_activity.length === 0 ? (
            <p className="form-hint">No audit activity recorded yet.</p>
          ) : (
            <ul className="activity-list">
              {data.recent_activity.map((item) => (
                <li key={item.id} className="activity-item">
                  <div className="activity-top">
                    <span className="activity-action">{item.action_display}</span>
                    <span>
                      {item.actor_name} &bull;{" "}
                      {new Date(item.created_at).toLocaleString("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </span>
                  </div>
                  <div className="activity-desc">{item.description}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
