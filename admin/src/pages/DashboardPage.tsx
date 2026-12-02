/**
 * admin/src/pages/DashboardPage.tsx
 * Authenticated admin landing page (Phase 3).
 * Displays verified session details and live module implementation progress.
 */

import { useAuth } from "../hooks/useAuth";

const MODULES = [
  { name: "Admin JWT Authentication & Protected Routes", phase: "Phase 3", done: true },
  { name: "Availability Calendar & Date Blocking", phase: "Phase 4", done: true },
  { name: "Booking Approvals, Rejections & Cancellations", phase: "Phase 5", done: true },
  { name: "Online (Razorpay) & Offline Cash Payments", phase: "Phase 6", done: false },
  { name: "PDF Pavti Generation & QR Verification", phase: "Phase 7", done: false },
  { name: "Live KPIs, Charts, Users, Reports & Hall Settings", phase: "Phase 8", done: false },
];

export default function DashboardPage() {
  const { user } = useAuth();

  return (
    <div>
      <section className="welcome-banner">
        <h2>Assalamu Alaikum, {user?.full_name}</h2>
        <p>
          You are securely signed in to the Memon Samaj Wadi Committee Admin
          Dashboard using JWT authentication.
        </p>
      </section>

      <section className="info-grid">
        <div className="card">
          <div className="info-card-label">Signed-In Administrator</div>
          <div className="info-card-value">{user?.full_name}</div>
          <p className="form-hint" style={{ marginTop: 6 }}>
            Mobile: {user?.mobile_number}
          </p>
        </div>

        <div className="card">
          <div className="info-card-label">Access Role</div>
          <div className="info-card-value">
            <span className="badge badge-success">{user?.role}</span>
          </div>
          <p className="form-hint" style={{ marginTop: 8 }}>
            Protected route &amp; backend RBAC active
          </p>
        </div>

        <div className="card">
          <div className="info-card-label">Current Build Stage</div>
          <div className="info-card-value">
            <span className="badge badge-gold">Phase 5 — Booking Management</span>
          </div>
          <p className="form-hint" style={{ marginTop: 8 }}>
            Approvals &amp; calendar live &bull; Payments connect in Phase 6
          </p>
        </div>
      </section>

      <section className="card">
        <h3 style={{ fontSize: "1.05rem", fontWeight: 700 }}>
          Dashboard Module Rollout Status
        </h3>
        <p className="form-hint" style={{ marginTop: 4 }}>
          No mock data is shown here — each module connects directly to live
          PostgreSQL APIs as its phase is implemented.
        </p>

        <ul className="roadmap-list">
          {MODULES.map((m) => (
            <li key={m.name} className="roadmap-item">
              <span>{m.name}</span>
              <span className={`badge ${m.done ? "badge-success" : "badge-muted"}`}>
                {m.done ? "Implemented" : m.phase}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

