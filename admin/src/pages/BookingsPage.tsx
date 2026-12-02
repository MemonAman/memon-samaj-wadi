/**
 * admin/src/pages/BookingsPage.tsx
 * Module 3: Admin Booking Management (Phase 5).
 * Search, filter, inspect details, and approve/reject/cancel booking requests.
 */

import React, { useCallback, useEffect, useState } from "react";
import { bookingService } from "../services/bookingService";
import type { BookingRecord } from "../services/bookingService";
import { paymentService } from "../services/paymentService";
import type { PaymentRecord } from "../services/paymentService";
import { receiptService } from "../services/receiptService";
import { extractApiError } from "../services/api";

const STATUS_OPTIONS = [
  "ALL",
  "PENDING",
  "APPROVED",
  "CONFIRMED",
  "REJECTED",
  "CANCELLED",
  "EXPIRED",
];

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
}

export default function BookingsPage() {
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateFilter, setDateFilter] = useState("");

  const [selected, setSelected] = useState<BookingRecord | null>(null);
  const [selectedPayments, setSelectedPayments] = useState<PaymentRecord[]>([]);
  const [activeAction, setActiveAction] = useState<"APPROVE" | "REJECT" | "CANCEL" | null>(
    null
  );
  const [reasonInput, setReasonInput] = useState("");
  const [notesInput, setNotesInput] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchBookings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await bookingService.listBookings({
        status: statusFilter,
        search: searchQuery.trim() || undefined,
        date: dateFilter || undefined,
      });
      setBookings(list);
    } catch (err) {
      setError(extractApiError(err, "Failed to load booking requests."));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery, dateFilter]);

  useEffect(() => {
    fetchBookings();
  }, [fetchBookings]);

  const openModal = async (booking: BookingRecord) => {
    setSelected(booking);
    setSelectedPayments([]);
    setActiveAction(null);
    setReasonInput("");
    setNotesInput(booking.admin_notes || "");
    setError(null);
    try {
      const history = await paymentService.getBookingPayments(booking.id);
      setSelectedPayments(history);
    } catch {
      setSelectedPayments([]);
    }
  };

  const handleActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !activeAction) return;

    setError(null);
    setActionSuccess(null);
    setSubmitting(true);

    try {
      let updated: BookingRecord;
      if (activeAction === "APPROVE") {
        updated = await bookingService.approveBooking(selected.id, notesInput);
        setActionSuccess(`Approved ${updated.booking_reference}.`);
      } else if (activeAction === "REJECT") {
        updated = await bookingService.rejectBooking(
          selected.id,
          reasonInput,
          notesInput
        );
        setActionSuccess(
          `Rejected ${updated.booking_reference} and released ${updated.booking_date}.`
        );
      } else {
        updated = await bookingService.cancelBooking(
          selected.id,
          reasonInput,
          notesInput
        );
        setActionSuccess(
          `Cancelled ${updated.booking_reference} and released ${updated.booking_date}.`
        );
      }

      setSelected(updated);
      setActiveAction(null);
      setReasonInput("");
      await fetchBookings();
      window.dispatchEvent(new Event("msw:bookings-updated"));
    } catch (err) {
      setError(extractApiError(err, "Action failed."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}
      {actionSuccess && <div className="alert alert-success">{actionSuccess}</div>}

      <div className="card">
        <div className="bookings-filters">
          <div className="filter-field filter-field-grow">
            <label htmlFor="searchBookings" className="form-label">
              Search (Reference / Name / Mobile)
            </label>
            <input
              id="searchBookings"
              type="text"
              className="form-input"
              placeholder="e.g. MSW-2026-0001 or +9198..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="filter-field">
            <label htmlFor="statusFilter" className="form-label">
              Status
            </label>
            <select
              id="statusFilter"
              className="form-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt === "ALL" ? "All Statuses" : opt}
                </option>
              ))}
            </select>
          </div>

          <div className="filter-field">
            <label htmlFor="dateFilter" className="form-label">
              Booking Date
            </label>
            <input
              id="dateFilter"
              type="date"
              className="form-input"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
            />
          </div>

          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setStatusFilter("ALL");
              setSearchQuery("");
              setDateFilter("");
            }}
          >
            Reset
          </button>
        </div>

        <div className="blocks-table-wrap">
          {loading ? (
            <p className="form-hint" style={{ padding: "18px 0" }}>
              Loading booking requests...
            </p>
          ) : bookings.length === 0 ? (
            <p className="form-hint" style={{ padding: "18px 0" }}>
              No bookings match the selected filters.
            </p>
          ) : (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Function</th>
                  <th>Booking Status</th>
                  <th>Payment</th>
                  <th>Total</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <strong>{b.booking_reference}</strong>
                    </td>
                    <td>{b.booking_date}</td>
                    <td>
                      <div>{b.customer_name}</div>
                      <div className="form-hint">{b.customer_mobile}</div>
                    </td>
                    <td>{b.function_type_display}</td>
                    <td>
                      <span className={`status-pill status-${b.status}`}>
                        {b.status}
                      </span>
                    </td>
                    <td>
                      <span className={`status-pill pay-${b.payment_status}`}>
                        {b.payment_status}
                      </span>
                    </td>
                    <td>₹{Number(b.total_amount).toLocaleString("en-IN")}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => openModal(b)}
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Booking Detail & Decision Modal */}
      {selected && (
        <div
          className="modal-backdrop"
          onClick={() => !submitting && setSelected(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">{selected.booking_reference}</h2>
                <div className="form-hint">
                  Submitted {formatDateTime(selected.created_at)}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </div>

            <div className="modal-body">
              <div className="detail-grid">
                <div className="detail-box">
                  <div className="detail-box-label">Booking Status</div>
                  <div className="detail-box-val">
                    <span className={`status-pill status-${selected.status}`}>
                      {selected.status_display}
                    </span>
                  </div>
                </div>
                <div className="detail-box">
                  <div className="detail-box-label">Payment Status</div>
                  <div className="detail-box-val">
                    <span className={`status-pill pay-${selected.payment_status}`}>
                      {selected.payment_status}
                    </span>
                  </div>
                </div>
                <div className="detail-box">
                  <div className="detail-box-label">Event Date (24 Hours)</div>
                  <div className="detail-box-val">{selected.booking_date}</div>
                </div>
                <div className="detail-box">
                  <div className="detail-box-label">Function Type</div>
                  <div className="detail-box-val">{selected.function_type_display}</div>
                </div>
                <div className="detail-box">
                  <div className="detail-box-label">Customer</div>
                  <div className="detail-box-val">
                    {selected.customer_name} ({selected.customer_mobile})
                  </div>
                </div>
                <div className="detail-box">
                  <div className="detail-box-label">Charges / Advance / Paid</div>
                  <div className="detail-box-val">
                    ₹{Number(selected.total_amount).toLocaleString("en-IN")} / ₹
                    {Number(selected.advance_amount_required).toLocaleString("en-IN")} / ₹
                    {Number(selected.amount_paid).toLocaleString("en-IN")}
                  </div>
                </div>
              </div>

              {selected.function_description && (
                <div className="detail-kv">
                  <strong>Function Details:</strong> {selected.function_description}
                </div>
              )}
              {selected.customer_address && (
                <div className="detail-kv">
                  <strong>Customer Address:</strong> {selected.customer_address}
                </div>
              )}
              {selected.pending_expires_at && selected.status === "PENDING" && (
                <div className="detail-kv">
                  <strong>Pending Hold Expires:</strong>{" "}
                  {formatDateTime(selected.pending_expires_at)}
                </div>
              )}
              {selected.approved_by_name && (
                <div className="detail-kv">
                  <strong>Approved By:</strong> {selected.approved_by_name} on{" "}
                  {formatDateTime(selected.approved_at)}
                </div>
              )}
              {selected.rejection_reason && (
                <div className="detail-kv">
                  <strong>Rejection Reason:</strong> {selected.rejection_reason} (by{" "}
                  {selected.rejected_by_name || "Admin"})
                </div>
              )}
              {selected.cancellation_reason && (
                <div className="detail-kv">
                  <strong>Cancellation Reason:</strong> {selected.cancellation_reason} (by{" "}
                  {selected.cancelled_by_name || "User"})
                </div>
              )}

              {selectedPayments.length > 0 && (
                <div style={{ marginTop: 16 }}>
                  <div className="form-label" style={{ marginBottom: 8 }}>
                    Payment History ({selectedPayments.length})
                  </div>
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Method</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th>Reference / ID</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedPayments.map((p) => (
                        <tr key={p.id}>
                          <td>{p.payment_method_display}</td>
                          <td>₹{Number(p.amount).toLocaleString("en-IN")}</td>
                          <td>{p.payment_status}</td>
                          <td>{p.razorpay_payment_id || p.payment_reference || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Action Controls */}
              {(selected.status === "PENDING" ||
                selected.status === "APPROVED" ||
                selected.status === "CONFIRMED") && (
                <div className="action-panel">
                  <div className="form-label">Administrator Actions</div>
                  <div className="action-buttons-row">
                    {selected.status === "PENDING" && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setActiveAction("APPROVE")}
                      >
                        Approve Request
                      </button>
                    )}
                    {(selected.status === "PENDING" ||
                      selected.status === "APPROVED") && (
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        onClick={() => setActiveAction("REJECT")}
                      >
                        Reject Request
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setActiveAction("CANCEL")}
                    >
                      Cancel Booking
                    </button>
                    {selected.status === "CONFIRMED" && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() =>
                          receiptService
                            .downloadPdf(
                              selected.id,
                              `${selected.booking_reference}-Pavti.pdf`
                            )
                            .catch((err) =>
                              setError(
                                extractApiError(err, "Could not download Pavti.")
                              )
                            )
                        }
                      >
                        Download Pavti PDF
                      </button>
                    )}
                  </div>

                  {activeAction && (
                    <form onSubmit={handleActionSubmit} style={{ marginTop: 16 }}>
                      {(activeAction === "REJECT" || activeAction === "CANCEL") && (
                        <div className="form-group">
                          <label htmlFor="actionReason" className="form-label">
                            {activeAction === "REJECT"
                              ? "Rejection Reason *"
                              : "Cancellation Reason *"}
                          </label>
                          <input
                            id="actionReason"
                            type="text"
                            className="form-input"
                            placeholder="Enter clear reason (recorded in audit log)"
                            value={reasonInput}
                            onChange={(e) => setReasonInput(e.target.value)}
                            required
                            minLength={3}
                          />
                        </div>
                      )}

                      <div className="form-group">
                        <label htmlFor="adminNotes" className="form-label">
                          Admin Notes (Optional)
                        </label>
                        <input
                          id="adminNotes"
                          type="text"
                          className="form-input"
                          placeholder="Internal committee notes"
                          value={notesInput}
                          onChange={(e) => setNotesInput(e.target.value)}
                        />
                      </div>

                      <div className="action-buttons-row">
                        <button
                          type="submit"
                          className="btn btn-primary btn-sm"
                          disabled={submitting}
                        >
                          {submitting
                            ? "Processing..."
                            : `Confirm ${activeAction}`}
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={submitting}
                          onClick={() => setActiveAction(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
