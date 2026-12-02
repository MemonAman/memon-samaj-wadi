/**
 * admin/src/pages/ReportsPage.tsx
 * Phase 8 Reports & Analytics:
 * - Daily / Monthly / Yearly / Custom date-range financial & booking reports
 * - Function type breakdown & Online vs Offline cash split
 * - One-click CSV and PDF export
 */

import { useCallback, useEffect, useState } from "react";
import { reportService } from "../services/reportService";
import type {
  ReportFilterParams,
  ReportPayload,
  ReportPeriod,
} from "../services/reportService";
import { extractApiError } from "../services/api";

function getIstDefaults() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return {
    today: `${y}-${m}-${d}`,
    month: `${y}-${m}`,
    year: `${y}`,
    monthStart: `${y}-${m}-01`,
  };
}

function formatInr(val: string | number): string {
  return `₹${(Number(val) || 0).toLocaleString("en-IN")}`;
}

export default function ReportsPage() {
  const defaults = getIstDefaults();
  const [period, setPeriod] = useState<ReportPeriod>("monthly");
  const [dateVal, setDateVal] = useState(defaults.today);
  const [monthVal, setMonthVal] = useState(defaults.month);
  const [yearVal, setYearVal] = useState(defaults.year);
  const [startDate, setStartDate] = useState(defaults.monthStart);
  const [endDate, setEndDate] = useState(defaults.today);
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<"csv" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buildParams = useCallback((): ReportFilterParams => {
    return {
      period,
      date: period === "daily" ? dateVal : undefined,
      month: period === "monthly" ? monthVal : undefined,
      year: period === "yearly" ? yearVal : undefined,
      start_date: period === "custom" ? startDate : undefined,
      end_date: period === "custom" ? endDate : undefined,
      status: statusFilter,
    };
  }, [period, dateVal, monthVal, yearVal, startDate, endDate, statusFilter]);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await reportService.getReport(buildParams());
      setReport(data);
    } catch (err) {
      setError(extractApiError(err, "Failed to generate report."));
    } finally {
      setLoading(false);
    }
  }, [buildParams]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  const handleExport = async (fmt: "csv" | "pdf") => {
    setExporting(fmt);
    setError(null);
    try {
      await reportService.exportReport(fmt, buildParams());
    } catch (err) {
      setError(extractApiError(err, `Failed to export ${fmt.toUpperCase()} report.`));
    } finally {
      setExporting(null);
    }
  };

  const s = report?.summary;

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="chart-header">
          <div>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 700 }}>
              Booking &amp; Financial Reports
            </h2>
            <p className="form-hint">
              Filter by daily, monthly, yearly, or custom windows and export PDF or CSV ledgers.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={loading || exporting !== null}
              onClick={() => handleExport("csv")}
            >
              {exporting === "csv" ? "Exporting CSV..." : "Export CSV"}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={loading || exporting !== null}
              onClick={() => handleExport("pdf")}
            >
              {exporting === "pdf" ? "Exporting PDF..." : "Export PDF Report"}
            </button>
          </div>
        </div>

        <div className="bookings-filters" style={{ marginBottom: 0 }}>
          <div className="filter-field">
            <label htmlFor="reportPeriod" className="form-label">
              Report Period
            </label>
            <select
              id="reportPeriod"
              className="form-input"
              value={period}
              onChange={(e) => setPeriod(e.target.value as ReportPeriod)}
            >
              <option value="daily">Daily</option>
              <option value="monthly">Monthly</option>
              <option value="yearly">Yearly</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>

          {period === "daily" && (
            <div className="filter-field">
              <label htmlFor="reportDate" className="form-label">
                Date
              </label>
              <input
                id="reportDate"
                type="date"
                className="form-input"
                value={dateVal}
                onChange={(e) => setDateVal(e.target.value)}
              />
            </div>
          )}

          {period === "monthly" && (
            <div className="filter-field">
              <label htmlFor="reportMonth" className="form-label">
                Month
              </label>
              <input
                id="reportMonth"
                type="month"
                className="form-input"
                value={monthVal}
                onChange={(e) => setMonthVal(e.target.value)}
              />
            </div>
          )}

          {period === "yearly" && (
            <div className="filter-field">
              <label htmlFor="reportYear" className="form-label">
                Year
              </label>
              <input
                id="reportYear"
                type="number"
                min={2020}
                max={2099}
                className="form-input"
                value={yearVal}
                onChange={(e) => setYearVal(e.target.value)}
              />
            </div>
          )}

          {period === "custom" && (
            <>
              <div className="filter-field">
                <label htmlFor="reportStart" className="form-label">
                  From Date
                </label>
                <input
                  id="reportStart"
                  type="date"
                  className="form-input"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="filter-field">
                <label htmlFor="reportEnd" className="form-label">
                  To Date
                </label>
                <input
                  id="reportEnd"
                  type="date"
                  className="form-input"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </>
          )}

          <div className="filter-field">
            <label htmlFor="reportStatus" className="form-label">
              Booking Status
            </label>
            <select
              id="reportStatus"
              className="form-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="CONFIRMED">Confirmed</option>
              <option value="APPROVED">Approved</option>
              <option value="PENDING">Pending</option>
              <option value="CANCELLED">Cancelled</option>
              <option value="REJECTED">Rejected</option>
              <option value="EXPIRED">Expired</option>
            </select>
          </div>
        </div>
      </div>

      {/* Summary KPIs */}
      {s && (
        <section className="kpi-grid-6">
          <div className="kpi-card">
            <div className="info-card-label">Window Bookings</div>
            <div className="kpi-number">{s.total_bookings}</div>
            <div className="kpi-sub">
              {s.confirmed_bookings} confirmed &bull; {s.pending_bookings} pending
            </div>
          </div>

          <div className="kpi-card">
            <div className="info-card-label">Active Contract Value</div>
            <div className="kpi-number">{formatInr(s.booking_contract_value)}</div>
            <div className="kpi-sub">
              Paid on events: {formatInr(s.paid_against_period_bookings)}
            </div>
          </div>

          <div className="kpi-card kpi-card-highlight">
            <div className="info-card-label">Collections in Window</div>
            <div className="kpi-number">
              {formatInr(s.collections_in_period_total)}
            </div>
            <div className="kpi-sub">{s.transactions_count} verified transaction(s)</div>
          </div>

          <div className="kpi-card">
            <div className="info-card-label">Online vs Offline Cash</div>
            <div className="kpi-number" style={{ fontSize: "1.12rem" }}>
              {formatInr(s.collections_online)} / {formatInr(s.collections_offline)}
            </div>
            <div className="kpi-sub">
              Outstanding balance: {formatInr(s.outstanding_on_period_bookings)}
            </div>
          </div>
        </section>
      )}

      {/* Breakdown & Bookings Table */}
      <div className="dashboard-split-grid">
        <div className="card">
          <h3 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: 12 }}>
            Bookings in Period ({report?.bookings.length ?? 0})
          </h3>
          {loading ? (
            <p className="form-hint">Compiling report...</p>
          ) : !report || report.bookings.length === 0 ? (
            <p className="form-hint">No bookings match this period and status.</p>
          ) : (
            <div className="blocks-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Ref &amp; Date</th>
                    <th>Customer</th>
                    <th>Status</th>
                    <th>Paid / Total</th>
                    <th>Pavti</th>
                  </tr>
                </thead>
                <tbody>
                  {report.bookings.map((b) => (
                    <tr key={b.id}>
                      <td>
                        <strong>{b.booking_reference}</strong>
                        <div className="form-hint">{b.booking_date}</div>
                      </td>
                      <td>
                        <div>{b.customer_name}</div>
                        <div className="form-hint">{b.function_type_display}</div>
                      </td>
                      <td>
                        <span className={`status-pill status-${b.status}`}>
                          {b.status}
                        </span>
                      </td>
                      <td>
                        <div>
                          {formatInr(b.amount_paid)} / {formatInr(b.total_amount)}
                        </div>
                        {Number(b.balance_amount) > 0 && (
                          <div className="form-hint">
                            Due: {formatInr(b.balance_amount)}
                          </div>
                        )}
                      </td>
                      <td>{b.receipt_number || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card">
          <h3 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: 12 }}>
            Function Type Breakdown &amp; Cashflow
          </h3>
          {!report || report.function_breakdown.length === 0 ? (
            <p className="form-hint">No function breakdown available for empty period.</p>
          ) : (
            <div className="blocks-table-wrap" style={{ marginBottom: 20 }}>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Function Type</th>
                    <th>Bookings</th>
                    <th>Paid Towards Events</th>
                  </tr>
                </thead>
                <tbody>
                  {report.function_breakdown.map((item) => (
                    <tr key={item.function_type}>
                      <td>
                        <strong>{item.function_type}</strong>
                      </td>
                      <td>{item.count}</td>
                      <td>{formatInr(item.collected)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h4 style={{ fontSize: "0.94rem", fontWeight: 700, marginBottom: 10 }}>
            Transactions Received in Window ({report?.payments.length ?? 0})
          </h4>
          {!report || report.payments.length === 0 ? (
            <p className="form-hint">No verified payments recorded in this date window.</p>
          ) : (
            <div className="blocks-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Booking Ref</th>
                    <th>Method</th>
                    <th>Amount</th>
                    <th>Received By</th>
                  </tr>
                </thead>
                <tbody>
                  {report.payments.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <strong>{p.booking_reference}</strong>
                        <div className="form-hint">{p.customer_name}</div>
                      </td>
                      <td>{p.payment_method}</td>
                      <td>{formatInr(p.amount)}</td>
                      <td>{p.received_by_name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
