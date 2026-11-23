/**
 * admin/src/pages/LoginPage.tsx
 * Secure administrator login page (mobile_number + password -> JWT).
 */

import React, { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { extractApiError } from "../services/api";

export default function LoginPage() {
  const { isAuthenticated, isLoading, login } = useAuth();
  const navigate = useNavigate();

  const [mobileNumber, setMobileNumber] = useState("+91");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isLoading) {
    return (
      <div className="loading-screen">
        <div className="spinner" />
        <p>Checking session...</p>
      </div>
    );
  }

  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanedMobile = mobileNumber.trim();
    if (!cleanedMobile || !password) {
      setError("Please enter both mobile number and password.");
      return;
    }

    setSubmitting(true);
    try {
      await login(cleanedMobile, password);
      navigate("/", { replace: true });
    } catch (err) {
      const msg = extractApiError(err, "Login failed. Please check credentials.");
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-card-banner">
          <div className="auth-brand-badge">MSW</div>
          <h1 className="auth-title">Memon Samaj Wadi</h1>
          <p className="auth-subtitle">Committee Administration Portal</p>
        </div>

        <div className="auth-card-body">
          {error && <div className="alert alert-error">{error}</div>}

          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label htmlFor="mobileNumber" className="form-label">
                Admin Mobile Number
              </label>
              <input
                id="mobileNumber"
                type="tel"
                className="form-input"
                placeholder="+919999999999"
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                autoComplete="username"
                required
              />
              <span className="form-hint">
                Include country code, e.g. +919999999999
              </span>
            </div>

            <div className="form-group">
              <label htmlFor="password" className="form-label">
                Password
              </label>
              <div className="password-input-wrap">
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  className="form-input"
                  placeholder="Enter admin password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="password-toggle-btn"
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-full"
              disabled={submitting}
            >
              {submitting ? "Signing in..." : "Sign In to Dashboard"}
            </button>
          </form>

          <p className="auth-footer-note">
            Authorized Samaj administrators only. All sign-ins are audited.
          </p>
        </div>
      </div>
    </div>
  );
}

