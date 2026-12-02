/**
 * admin/src/pages/CalendarPage.tsx
 * Module 4: Complete Admin Calendar Management + Manual Date Blocking (Phase 4).
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { calendarService } from "../services/calendarService";
import type {
  AdminCalendarDay,
  AdminCalendarResponse,
  BlockedDateRecord,
} from "../services/calendarService";
import { extractApiError } from "../services/api";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatMonthParam(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function getCurrentIstMonth(): { year: number; month: number } {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export default function CalendarPage() {
  const initial = useMemo(() => getCurrentIstMonth(), []);
  const [year, setYear] = useState(initial.year);
  const [month, setMonth] = useState(initial.month);

  const [calendarData, setCalendarData] = useState<AdminCalendarResponse | null>(null);
  const [blockedList, setBlockedList] = useState<BlockedDateRecord[]>([]);
  const [selectedDateStr, setSelectedDateStr] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const [blockReason, setBlockReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const monthParam = formatMonthParam(year, month);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cal, blocks] = await Promise.all([
        calendarService.getAdminCalendar(monthParam),
        calendarService.getBlockedDates(),
      ]);
      setCalendarData(cal);
      setBlockedList(blocks);

      setSelectedDateStr((prev) => {
        if (prev && cal.days.some((d) => d.date === prev)) return prev;
        const todayDay = cal.days.find((d) => d.date === cal.today);
        return todayDay ? todayDay.date : cal.days[0]?.date ?? null;
      });
    } catch (err) {
      setError(extractApiError(err, "Failed to load calendar."));
    } finally {
      setLoading(false);
    }
  }, [monthParam]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handlePrevMonth = () => {
    setActionMsg(null);
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setActionMsg(null);
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const handleGoToday = () => {
    setActionMsg(null);
    const cur = getCurrentIstMonth();
    setYear(cur.year);
    setMonth(cur.month);
    setSelectedDateStr(calendarData?.today || null);
  };

  const selectedDay: AdminCalendarDay | null = useMemo(() => {
    if (!calendarData || !selectedDateStr) return null;
    return calendarData.days.find((d) => d.date === selectedDateStr) || null;
  }, [calendarData, selectedDateStr]);

  // Calculate leading empty cells so day 1 aligns with its weekday (Sunday = 0)
  const leadingEmptyCount = useMemo(() => {
    if (!calendarData || calendarData.days.length === 0) return 0;
    const firstDate = new Date(`${calendarData.days[0].date}T00:00:00`);
    return firstDate.getDay();
  }, [calendarData]);

  const handleBlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDay) return;
    setError(null);
    setActionMsg(null);

    if (blockReason.trim().length < 3) {
      setError("Please enter a block reason (at least 3 characters).");
      return;
    }

    setSubmitting(true);
    try {
      await calendarService.blockDate(selectedDay.date, blockReason.trim());
      setBlockReason("");
      setActionMsg(`Blocked ${selectedDay.date} successfully.`);
      await loadData();
    } catch (err) {
      setError(extractApiError(err, "Failed to block date."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnblock = async (blockId: number, dateStr: string) => {
    setError(null);
    setActionMsg(null);
    setSubmitting(true);
    try {
      await calendarService.unblockDate(blockId);
      setActionMsg(`Unblocked ${dateStr}. Date is now available.`);
      await loadData();
    } catch (err) {
      setError(extractApiError(err, "Failed to unblock date."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}
      {actionMsg && <div className="alert alert-success">{actionMsg}</div>}

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="calendar-toolbar">
          <div className="calendar-month-controls">
            <button
              type="button"
              className="btn btn-outline"
              onClick={handlePrevMonth}
            >
              ← Prev
            </button>
            <div className="calendar-month-title">
              {calendarData?.month_name || monthParam}
            </div>
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleNextMonth}
            >
              Next →
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleGoToday}
            >
              Today
            </button>
          </div>

          {calendarData && (
            <div className="calendar-legend">
              <span className="legend-pill">
                <span className="legend-dot dot-available" />
                Available ({calendarData.summary.available})
              </span>
              <span className="legend-pill">
                <span className="legend-dot dot-pending" />
                Pending ({calendarData.summary.pending})
              </span>
              <span className="legend-pill">
                <span className="legend-dot dot-approved" />
                Approved ({calendarData.summary.approved})
              </span>
              <span className="legend-pill">
                <span className="legend-dot dot-confirmed" />
                Confirmed ({calendarData.summary.confirmed})
              </span>
              <span className="legend-pill">
                <span className="legend-dot dot-blocked" />
                Blocked ({calendarData.summary.blocked})
              </span>
            </div>
          )}
        </div>

        {loading && !calendarData ? (
          <div style={{ padding: 40, textAlign: "center", color: "var(--color-text-muted)" }}>
            Loading calendar availability...
          </div>
        ) : (
          <div className="calendar-layout">
            <div>
              <div className="calendar-weekdays">
                {WEEKDAYS.map((wd) => (
                  <div key={wd} className="calendar-weekday">
                    {wd}
                  </div>
                ))}
              </div>

              <div className="calendar-grid">
                {Array.from({ length: leadingEmptyCount }).map((_, idx) => (
                  <div key={`empty-${idx}`} className="calendar-cell-empty" />
                ))}

                {calendarData?.days.map((day) => {
                  const isSelected = day.date === selectedDateStr;
                  const isToday = day.date === calendarData.today;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      className={`calendar-day-btn day-${day.status} ${
                        isSelected ? "selected" : ""
                      }`}
                      onClick={() => {
                        setSelectedDateStr(day.date);
                        setError(null);
                        setActionMsg(null);
                      }}
                    >
                      <div className="calendar-day-top">
                        <span className="calendar-day-num">{day.day}</span>
                        {isToday && <span className="calendar-today-dot">Today</span>}
                      </div>

                      <div>
                        <div className="calendar-day-tag">
                          {day.booking
                            ? day.booking.status
                            : day.blocked
                            ? "BLOCKED"
                            : day.status}
                        </div>
                        {day.cancelled_history.length > 0 && (
                          <div className="calendar-cancelled-dot">
                            {day.cancelled_history.length} cancelled/rej.
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="card" style={{ background: "var(--color-surface-muted)" }}>
              {selectedDay ? (
                <div>
                  <div className="day-detail-header">
                    <div>
                      <div className="day-detail-date">{selectedDay.date}</div>
                      <div className="form-hint">{selectedDay.weekday} &bull; Asia/Kolkata</div>
                    </div>
                    <span className="badge badge-gold">{selectedDay.status}</span>
                  </div>

                  {selectedDay.booking && (
                    <div>
                      <div className="detail-kv">
                        <strong>Reference:</strong> {selectedDay.booking.booking_reference}
                      </div>
                      <div className="detail-kv">
                        <strong>Customer:</strong> {selectedDay.booking.customer_name}
                      </div>
                      <div className="detail-kv">
                        <strong>Mobile:</strong> {selectedDay.booking.customer_mobile}
                      </div>
                      <div className="detail-kv">
                        <strong>Function:</strong> {selectedDay.booking.function_type}
                      </div>
                      <div className="detail-kv">
                        <strong>Status:</strong> {selectedDay.booking.status_display}
                      </div>
                    </div>
                  )}

                  {selectedDay.blocked && (
                    <div>
                      <div className="detail-kv">
                        <strong>Blocked Reason:</strong> {selectedDay.blocked.reason}
                      </div>
                      <div className="detail-kv">
                        <strong>Blocked By:</strong> {selectedDay.blocked.blocked_by}
                      </div>
                      <button
                        type="button"
                        className="btn btn-outline btn-full"
                        style={{ marginTop: 12 }}
                        disabled={submitting}
                        onClick={() =>
                          handleUnblock(selectedDay.blocked!.id, selectedDay.date)
                        }
                      >
                        {submitting ? "Unblocking..." : "Unblock This Date"}
                      </button>
                    </div>
                  )}

                  {selectedDay.status === "AVAILABLE" && (
                    <form onSubmit={handleBlockSubmit}>
                      <p className="form-hint" style={{ marginBottom: 12 }}>
                        This date is open for customers. You can manually block it
                        for maintenance, repairs, or Samaj events.
                      </p>
                      <div className="form-group">
                        <label htmlFor="blockReason" className="form-label">
                          Block Reason
                        </label>
                        <input
                          id="blockReason"
                          type="text"
                          className="form-input"
                          placeholder="e.g. Annual Maintenance / Samaj AGM"
                          value={blockReason}
                          onChange={(e) => setBlockReason(e.target.value)}
                          required
                        />
                      </div>
                      <button
                        type="submit"
                        className="btn btn-primary btn-full"
                        disabled={submitting}
                      >
                        {submitting ? "Blocking..." : "Block This Date"}
                      </button>
                    </form>
                  )}

                  {selectedDay.status === "PAST" && !selectedDay.booking && !selectedDay.blocked && (
                    <p className="form-hint">
                      Past calendar dates cannot be booked or blocked.
                    </p>
                  )}

                  {selectedDay.cancelled_history.length > 0 && (
                    <>
                      <hr className="detail-section-divider" />
                      <div className="form-label" style={{ marginBottom: 8 }}>
                        Cancelled / Rejected History
                      </div>
                      {selectedDay.cancelled_history.map((item) => (
                        <div key={item.id} className="detail-kv">
                          <strong>{item.booking_reference}</strong> ({item.status}) &mdash;{" "}
                          {item.customer_name}
                        </div>
                      ))}
                    </>
                  )}
                </div>
              ) : (
                <p className="form-hint">Select a calendar date to inspect or block.</p>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="card">
        <h3 style={{ fontSize: "1.05rem", fontWeight: 700 }}>
          Manually Blocked Dates ({blockedList.length})
        </h3>
        <p className="form-hint" style={{ marginTop: 4 }}>
          Customers cannot select or submit bookings for any date listed below.
        </p>

        <div className="blocks-table-wrap">
          {blockedList.length === 0 ? (
            <p className="form-hint" style={{ padding: "12px 0" }}>
              No dates are currently blocked.
            </p>
          ) : (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Reason</th>
                  <th>Blocked By</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {blockedList.map((blk) => (
                  <tr key={blk.id}>
                    <td>
                      <strong>{blk.blocked_date}</strong>
                    </td>
                    <td>{blk.reason}</td>
                    <td>{blk.blocked_by_name}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-danger-outline"
                        disabled={submitting}
                        onClick={() => handleUnblock(blk.id, blk.blocked_date)}
                      >
                        Unblock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
