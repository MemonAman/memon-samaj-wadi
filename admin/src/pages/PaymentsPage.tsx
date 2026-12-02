/**
 * admin/src/pages/PaymentsPage.tsx
 * Module 5: Admin Payment Management (Phase 6).
 * View online & offline transactions, filter history, and record offline cash payments.
 */

import React, { useCallback, useEffect, useState } from "react";
import { paymentService } from "../services/paymentService";
import type { AdminPaymentsResponse } from "../services/paymentService";
import { bookingService } from "../services/bookingService";
import type { BookingRecord } from "../services/bookingService";
import { extractApiError } from "../services/api";

function getTodayStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function PaymentsPage() {
  const [data, setData] = useState<AdminPaymentsResponse | null>(null);
  const [payableBookings, setPayableBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [methodFilter, setMethodFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  // Offline cash form modal
  const [showOfflineModal, setShowOfflineModal] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [paymentDate, setPaymentDate] = useState(getTodayStr());
  const [paymentReference, setPaymentReference] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [paymentsRes, approvedList, confirmedList] = await Promise.all([
        paymentService.listAdminPayments({
          method: methodFilter,
          status: statusFilter,
          search: searchQuery.trim() || undefined,
        }),
        bookingService.listBookings({ status: "APPROVED" }),
        bookingService.listBookings({ status: "CONFIRMED" }),
      ]);
      setData(paymentsRes);

      const withBalance = [...approvedList, ...confirmedList].filter(
        (b) => Number(b.balance_amount) > 0
      );
      setPayableBookings(withBalance);
    } catch (err) {
      setError(extractApiError(err, "Failed to load payments."));
    } finally {
      setLoading(false);
    }
  }, [methodFilter, statusFilter, searchQuery]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedBooking = payableBookings.find(
    (b) => String(b.id) === selectedBookingId
  );

  const handleBookingPick = (idStr: string) => {
    setSelectedBookingId(idStr);
    const found = payableBookings.find((b) => String(b.id) === idStr);
    if (found) {
      const remaining = Number(found.balance_amount);
      const advRemaining = Math.max(
        0,
        Number(found.advance_amount_required) - Number(found.amount_paid)
      );
      setAmount(
        advRemaining > 0
          ? advRemaining.toFixed(2)
          : remaining.toFixed(2)
      );
    }
  };

  const handleRecordOffline = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBookingId) return;
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await paymentService.recordOfflinePayment({
        booking_id: Number(selectedBookingId),
        amount,
        payment_date: paymentDate,
        payment_reference: paymentReference.trim(),
        notes: notes.trim(),
      });
      setSuccessMsg(res.message || "Cash payment recorded.");
      setShowOfflineModal(false);
      setSelectedBookingId("");
      setAmount("");
      setPaymentReference("");
      setNotes("");
      await loadData();
      window.dispatchEvent(new Event("msw:bookings-updated"));
    } catch (err) {
      setError(extractApiError(err, "Failed to record cash payment."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncPayment = async (paymentId: number) => {
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await paymentService.syncPaymentStatus(paymentId);
      setSuccessMsg(res.message);
      await loadData();
      window.dispatchEvent(new Event("msw:bookings-updated"));
    } catch (err) {
      setError(extractApiError(err, "Could not sync payment status with Razorpay."));
    }
  };

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}
      {successMsg && <div className="alert alert-success">{successMsg}</div>}

      {/* Summary KPI Row */}
      <section className="info-grid">
        <div className="card">
          <div className="info-card-label">Total Collected (Verified)</div>
          <div className="info-card-value">
            ₹{Number(data?.summary.total_collected || 0).toLocaleString("en-IN")}
          </div>
          <p className="form-hint" style={{ marginTop: 6 }}>
            Online + Office Cash combined
          </p>
        </div>

        <div className="card">
          <div className="info-card-label">Online Payments (Razorpay)</div>
          <div className="info-card-value">
            ₹{Number(data?.summary.online_collected || 0).toLocaleString("en-IN")}
          </div>
          <p className="form-hint" style={{ marginTop: 6 }}>
            Signature-verified transactions
          </p>
        </div>

        <div className="card">
          <div className="info-card-label">Offline Cash (Office)</div>
          <div className="info-card-value">
            ₹{Number(data?.summary.offline_collected || 0).toLocaleString("en-IN")}
          </div>
          <p className="form-hint" style={{ marginTop: 6 }}>
            Received by Samaj administrators
          </p>
        </div>
      </section>

      <div className="card">
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 700 }}>
              Payment Transactions
            </h2>
            <p className="form-hint">
              {payableBookings.length} active booking(s) have remaining balance
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setError(null);
              setShowOfflineModal(true);
            }}
          >
            + Record Offline Cash Payment
          </button>
        </div>

        <div className="bookings-filters">
          <div className="filter-field filter-field-grow">
            <label htmlFor="searchPayments" className="form-label">
              Search (Booking Ref / Customer / Txn / Voucher)
            </label>
            <input
              id="searchPayments"
              type="text"
              className="form-input"
              placeholder="MSW-2026-..., pay_..., or CASH-..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <div className="filter-field">
            <label htmlFor="methodFilter" className="form-label">
              Method
            </label>
            <select
              id="methodFilter"
              className="form-input"
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
            >
              <option value="ALL">All Methods</option>
              <option value="ONLINE">Online (Razorpay)</option>
              <option value="OFFLINE">Offline (Cash)</option>
            </select>
          </div>

          <div className="filter-field">
            <label htmlFor="payStatusFilter" className="form-label">
              Status
            </label>
            <select
              id="payStatusFilter"
              className="form-input"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="ALL">All Statuses</option>
              <option value="SUCCESS">Success</option>
              <option value="PENDING">Pending</option>
              <option value="FAILED">Failed</option>
              <option value="REFUNDED">Refunded</option>
            </select>
          </div>
        </div>

        <div className="blocks-table-wrap">
          {loading ? (
            <p className="form-hint" style={{ padding: "18px 0" }}>
              Loading payment history...
            </p>
          ) : !data || data.payments.length === 0 ? (
            <p className="form-hint" style={{ padding: "18px 0" }}>
              No payment records found.
            </p>
          ) : (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Booking Ref</th>
                  <th>Customer</th>
                  <th>Method</th>
                  <th>Amount</th>
                  <th>Status</th>
                  <th>Transaction / Voucher</th>
                  <th>Received By</th>
                  <th>Date</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.payments.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.booking_reference}</strong>
                      <div className="form-hint">{p.booking_date}</div>
                    </td>
                    <td>
                      <div>{p.customer_name}</div>
                      <div className="form-hint">{p.customer_mobile}</div>
                    </td>
                    <td>{p.payment_method_display}</td>
                    <td>
                      <strong>
                        ₹{Number(p.amount).toLocaleString("en-IN")}
                      </strong>
                    </td>
                    <td>
                      <span
                        className={`status-pill ${
                          p.payment_status === "SUCCESS"
                            ? "pay-PAID"
                            : p.payment_status === "PENDING"
                            ? "pay-PARTIALLY_PAID"
                            : "pay-UNPAID"
                        }`}
                      >
                        {p.payment_status}
                      </span>
                    </td>
                    <td>
                      {p.payment_method === "ONLINE"
                        ? p.razorpay_payment_id || p.razorpay_order_id || "—"
                        : p.payment_reference || "—"}
                    </td>
                    <td>{p.received_by_name || "Razorpay"}</td>
                    <td>{p.payment_date || p.created_at.slice(0, 10)}</td>
                    <td>
                      {p.payment_method === "ONLINE" &&
                      p.payment_status === "PENDING" ? (
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => handleSyncPayment(p.id)}
                        >
                          Sync Status
                        </button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Record Offline Cash Payment Modal */}
      {showOfflineModal && (
        <div
          className="modal-backdrop"
          onClick={() => !submitting && setShowOfflineModal(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">Record Offline Cash Payment</h2>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setShowOfflineModal(false)}
              >
                Close
              </button>
            </div>

            <div className="modal-body">
              {payableBookings.length === 0 ? (
                <p className="form-hint">
                  No APPROVED or CONFIRMED bookings currently have an unpaid balance.
                </p>
              ) : (
                <form onSubmit={handleRecordOffline}>
                  <div className="form-group">
                    <label htmlFor="offlineBooking" className="form-label">
                      Select Booking *
                    </label>
                    <select
                      id="offlineBooking"
                      className="form-input"
                      value={selectedBookingId}
                      onChange={(e) => handleBookingPick(e.target.value)}
                      required
                    >
                      <option value="">-- Choose booking --</option>
                      {payableBookings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.booking_reference} | {b.booking_date} | {b.customer_name} (Balance: ₹
                          {Number(b.balance_amount).toLocaleString("en-IN")})
                        </option>
                      ))}
                    </select>
                  </div>

                  {selectedBooking && (
                    <div className="detail-grid" style={{ marginBottom: 14 }}>
                      <div className="detail-box">
                        <div className="detail-box-label">Total / Paid</div>
                        <div className="detail-box-val">
                          ₹{Number(selectedBooking.total_amount).toLocaleString("en-IN")} / ₹
                          {Number(selectedBooking.amount_paid).toLocaleString("en-IN")}
                        </div>
                      </div>
                      <div className="detail-box">
                        <div className="detail-box-label">Remaining Balance</div>
                        <div className="detail-box-val">
                          ₹{Number(selectedBooking.balance_amount).toLocaleString("en-IN")}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="form-group">
                    <label htmlFor="cashAmount" className="form-label">
                      Amount Received (INR) *
                    </label>
                    <input
                      id="cashAmount"
                      type="number"
                      step="0.01"
                      min="1"
                      max={selectedBooking ? Number(selectedBooking.balance_amount) : undefined}
                      className="form-input"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="cashDate" className="form-label">
                      Payment Date *
                    </label>
                    <input
                      id="cashDate"
                      type="date"
                      className="form-input"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="cashRef" className="form-label">
                      Receipt / Voucher Reference *
                    </label>
                    <input
                      id="cashRef"
                      type="text"
                      className="form-input"
                      placeholder="e.g. OFFICE-CASH-2026-01"
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      required
                      minLength={2}
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="cashNotes" className="form-label">
                      Notes (Optional)
                    </label>
                    <input
                      id="cashNotes"
                      type="text"
                      className="form-input"
                      placeholder="e.g. Advance paid at Samaj office"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn btn-primary btn-full"
                    disabled={submitting}
                  >
                    {submitting ? "Saving Payment..." : "Save Cash Payment"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
