/**
 * admin/src/pages/VerifyReceiptPage.tsx
 * Public QR Verification Page (/verify-receipt/:code).
 * Displays only safe non-PII verification fields (no customer personal details).
 */

import React, { useCallback, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { receiptService } from "../services/receiptService";
import type { PublicVerifyResponse } from "../services/receiptService";
import axios from "axios";

export default function VerifyReceiptPage() {
  const { code } = useParams<{ code?: string }>();
  const navigate = useNavigate();

  const [inputCode, setInputCode] = useState(code || "");
  const [result, setResult] = useState<PublicVerifyResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(code));

  const runVerify = useCallback(async (targetCode: string) => {
    const trimmed = targetCode.trim();
    if (!trimmed) return;
    setLoading(true);
    try {
      const res = await receiptService.verifyPublic(trimmed);
      setResult(res);
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.data) {
        setResult(err.response.data as PublicVerifyResponse);
      } else {
        setResult({
          success: false,
          valid: false,
          message: "Unable to verify receipt right now.",
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (code) {
      setInputCode(code);
      runVerify(code);
    }
  }, [code, runVerify]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputCode.trim()) return;
    navigate(`/verify-receipt/${encodeURIComponent(inputCode.trim())}`);
  };

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ maxWidth: 520 }}>
        <div className="auth-card-banner">
          <div className="auth-brand-badge">MSW</div>
          <h1 className="auth-title">Memon Samaj Wadi</h1>
          <p className="auth-subtitle">Official Pavti QR Verification</p>
        </div>

        <div className="auth-card-body">
          <form onSubmit={handleSubmit} style={{ marginBottom: 18 }}>
            <div className="form-group">
              <label htmlFor="verifyCode" className="form-label">
                Receipt Number or Verification Code
              </label>
              <input
                id="verifyCode"
                type="text"
                className="form-input"
                placeholder="RCP-2026-000001 or QR UUID"
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value)}
                required
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={loading}
            >
              {loading ? "Verifying..." : "Verify Official Pavti"}
            </button>
          </form>

          {result && (
            <div
              className={`alert ${
                result.valid ? "alert-success" : "alert-error"
              }`}
              style={{ marginBottom: 0 }}
            >
              <div style={{ fontWeight: 800, fontSize: "1rem", marginBottom: 6 }}>
                {result.valid ? "✓ VALID OFFICIAL PAVTI" : "✗ INVALID / UNVERIFIED RECEIPT"}
              </div>
              <p style={{ marginBottom: result.receipt ? 12 : 0 }}>
                {result.message}
              </p>

              {result.receipt && (
                <div
                  style={{
                    background: "#ffffff",
                    color: "var(--color-text)",
                    borderRadius: 8,
                    padding: 12,
                    border: "1px solid var(--color-border)",
                  }}
                >
                  <div className="detail-kv">
                    <strong>Receipt No:</strong> {result.receipt.receipt_number}
                  </div>
                  <div className="detail-kv">
                    <strong>Booking Ref:</strong> {result.receipt.booking_reference}
                  </div>
                  <div className="detail-kv">
                    <strong>Hall Name:</strong> {result.receipt.hall_name}
                  </div>
                  <div className="detail-kv">
                    <strong>Booking Date:</strong> {result.receipt.booking_date} (24 Hours)
                  </div>
                  <div className="detail-kv" style={{ marginBottom: 0 }}>
                    <strong>Booking Status:</strong> {result.receipt.booking_status_display}
                  </div>
                </div>
              )}
            </div>
          )}

          <p className="auth-footer-note">
            For privacy, customer personal contact details are never exposed on public verification.
          </p>
        </div>
      </div>
    </div>
  );
}
