/**
 * admin/src/pages/ReceiptsPage.tsx
 * Module 6: Admin Receipt (Pavti) Management (Phase 7).
 */

import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { receiptService } from "../services/receiptService";
import type {
  ConfirmedMissingReceipt,
  ReceiptRecord,
} from "../services/receiptService";
import { extractApiError } from "../services/api";

export default function ReceiptsPage() {
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [missing, setMissing] = useState<ConfirmedMissingReceipt[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [selected, setSelected] = useState<ReceiptRecord | null>(null);
  const [reprintReason, setReprintReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadReceipts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await receiptService.listAdminReceipts(
        search.trim() || undefined
      );
      setReceipts(res.receipts);
      setMissing(res.confirmed_without_receipt);
    } catch (err) {
      setError(extractApiError(err, "Failed to load receipts."));
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadReceipts();
  }, [loadReceipts]);

  const handleDownload = async (r: ReceiptRecord) => {
    setError(null);
    try {
      await receiptService.downloadPdf(r.booking_id, `${r.receipt_number}.pdf`);
    } catch (err) {
      setError(extractApiError(err, "Failed to download Pavti PDF."));
    }
  };

  const handleGenerateMissing = async (bookingId: number) => {
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await receiptService.reprintOrGenerate(bookingId);
      setSuccessMsg(res.message);
      await loadReceipts();
    } catch (err) {
      setError(extractApiError(err, "Could not generate Pavti."));
    } finally {
      setSubmitting(false);
    }
  };

  const handleReprintSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await receiptService.reprintOrGenerate(
        selected.booking_id,
        reprintReason.trim() || "Admin reprint"
      );
      setSelected(res.receipt);
      setReprintReason("");
      setSuccessMsg(res.message);
      await loadReceipts();
    } catch (err) {
      setError(extractApiError(err, "Failed to reprint Pavti."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}
      {successMsg && <div className="alert alert-success">{successMsg}</div>}

      {missing.length > 0 && (
        <div className="card" style={{ marginBottom: 20 }}>
          <h3 style={{ fontSize: "1rem", fontWeight: 700, marginBottom: 8 }}>
            Confirmed Bookings Awaiting Pavti Generation ({missing.length})
          </h3>
          <div className="blocks-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Booking Ref</th>
                  <th>Event Date</th>
                  <th>Customer</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {missing.map((m) => (
                  <tr key={m.booking_id}>
                    <td>
                      <strong>{m.booking_reference}</strong>
                    </td>
                    <td>{m.booking_date}</td>
                    <td>
                      {m.customer_name} ({m.customer_mobile})
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={submitting}
                        onClick={() => handleGenerateMissing(m.booking_id)}
                      >
                        Generate Pavti
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="card">
        <div className="bookings-filters">
          <div className="filter-field filter-field-grow">
            <label htmlFor="searchReceipts" className="form-label">
              Search Official Pavtis (Receipt No / Booking Ref / Customer / Mobile)
            </label>
            <input
              id="searchReceipts"
              type="text"
              className="form-input"
              placeholder="RCP-2026-... or MSW-2026-..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Link to="/verify-receipt" className="btn btn-outline">
            Verify Receipt Code
          </Link>
        </div>

        <div className="blocks-table-wrap">
          {loading ? (
            <p className="form-hint" style={{ padding: "18px 0" }}>
              Loading official receipts...
            </p>
          ) : receipts.length === 0 ? (
            <p className="form-hint" style={{ padding: "18px 0" }}>
              No official Pavtis issued yet. Pavtis are issued automatically when an
              approved booking meets its payment threshold.
            </p>
          ) : (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Receipt No</th>
                  <th>Booking Ref</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Paid / Total</th>
                  <th>Reprints</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {receipts.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>{r.receipt_number}</strong>
                    </td>
                    <td>{r.booking_reference}</td>
                    <td>{r.booking_date}</td>
                    <td>
                      <div>{r.customer_name}</div>
                      <div className="form-hint">{r.customer_mobile}</div>
                    </td>
                    <td>
                      ₹{Number(r.amount_paid).toLocaleString("en-IN")} / ₹
                      {Number(r.total_amount).toLocaleString("en-IN")}
                    </td>
                    <td>{r.reprint_count}</td>
                    <td>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => handleDownload(r)}
                        >
                          Download PDF
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setSelected(r);
                            setReprintReason("");
                          }}
                        >
                          Details / Reprint
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Receipt Detail & Reprint Modal */}
      {selected && (
        <div
          className="modal-backdrop"
          onClick={() => !submitting && setSelected(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">{selected.receipt_number}</h2>
                <div className="form-hint">
                  Booking {selected.booking_reference} &bull; {selected.booking_date}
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
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 20,
                  alignItems: "center",
                  marginBottom: 18,
                }}
              >
                <img
                  src={selected.qr_image_base64}
                  alt={`QR for ${selected.receipt_number}`}
                  style={{
                    width: 132,
                    height: 132,
                    border: "1px solid var(--color-border)",
                    borderRadius: 8,
                  }}
                />
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div className="detail-kv">
                    <strong>Customer:</strong> {selected.customer_name} (
                    {selected.customer_mobile})
                  </div>
                  <div className="detail-kv">
                    <strong>Payment Status:</strong> {selected.payment_status} (Paid: ₹
                    {Number(selected.amount_paid).toLocaleString("en-IN")})
                  </div>
                  <div className="detail-kv">
                    <strong>QR Verification Code:</strong>{" "}
                    <code>{selected.qr_verification_code}</code>
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => handleDownload(selected)}
                    >
                      Download PDF Pavti
                    </button>
                    <Link
                      to={`/verify-receipt/${selected.qr_verification_code}`}
                      className="btn btn-outline btn-sm"
                      target="_blank"
                    >
                      Open Public Verification
                    </Link>
                  </div>
                </div>
              </div>

              <form onSubmit={handleReprintSubmit} className="action-panel">
                <div className="form-label" style={{ marginBottom: 8 }}>
                  Reprint / Regenerate Official Pavti
                </div>
                <div className="form-group">
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Reason for reprint (e.g. Updated payment balance / duplicate copy)"
                    value={reprintReason}
                    onChange={(e) => setReprintReason(e.target.value)}
                  />
                </div>
                <button
                  type="submit"
                  className="btn btn-outline btn-sm"
                  disabled={submitting}
                >
                  {submitting ? "Regenerating..." : "Regenerate & Record Reprint"}
                </button>
              </form>

              {selected.reprints.length > 0 && (
                <div style={{ marginTop: 18 }}>
                  <div className="form-label" style={{ marginBottom: 8 }}>
                    Reprint History ({selected.reprints.length})
                  </div>
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Admin</th>
                        <th>Reason</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.reprints.map((rep) => (
                        <tr key={rep.id}>
                          <td>{rep.reprinted_at.slice(0, 16).replace("T", " ")}</td>
                          <td>{rep.reprinted_by_name}</td>
                          <td>{rep.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
