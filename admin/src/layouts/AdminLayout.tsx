/**
 * admin/src/layouts/AdminLayout.tsx
 * Main dashboard shell with responsive sidebar, pending booking red-dot badge,
 * live new-booking popup alerts, and top header bar.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { bookingService } from "../services/bookingService";
import type { PendingBookingPreview } from "../services/bookingService";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", phase: "Active" },
  { to: "/bookings", label: "Bookings", phase: "Active" },
  { to: "/calendar", label: "Calendar", phase: "Active" },
  { to: "/payments", label: "Payments", phase: "Active" },
  { to: "/receipts", label: "Receipts (Pavti)", phase: "Phase 7" },
  { to: "/users", label: "Users", phase: "Phase 8" },
  { to: "/reports", label: "Reports", phase: "Phase 8" },
  { to: "/settings", label: "Hall Settings", phase: "Phase 8" },
];

const DISMISSED_POPUP_KEY = "msw_admin_dismissed_booking_id";

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [pendingCount, setPendingCount] = useState(0);
  const [popupBooking, setPopupBooking] = useState<PendingBookingPreview | null>(null);
  const lastAlertedIdRef = useRef<number>(
    Number(localStorage.getItem(DISMISSED_POPUP_KEY) || "0")
  );

  const checkPendingBookings = useCallback(async () => {
    try {
      const summary = await bookingService.getPendingSummary();
      setPendingCount(summary.pending_count);

      if (summary.latest_pending) {
        const latestId = summary.latest_pending.id;
        if (latestId > lastAlertedIdRef.current) {
          setPopupBooking(summary.latest_pending);
        }
      } else {
        setPopupBooking(null);
      }
    } catch {
      // Ignore transient network errors during background polling
    }
  }, []);

  useEffect(() => {
    checkPendingBookings();
    const interval = setInterval(checkPendingBookings, 12000);

    const handleRefreshEvent = () => {
      checkPendingBookings();
    };
    window.addEventListener("msw:bookings-updated", handleRefreshEvent);
    window.addEventListener("focus", handleRefreshEvent);

    return () => {
      clearInterval(interval);
      window.removeEventListener("msw:bookings-updated", handleRefreshEvent);
      window.removeEventListener("focus", handleRefreshEvent);
    };
  }, [checkPendingBookings]);

  const dismissPopup = () => {
    if (popupBooking) {
      lastAlertedIdRef.current = popupBooking.id;
      localStorage.setItem(DISMISSED_POPUP_KEY, String(popupBooking.id));
    }
    setPopupBooking(null);
  };

  const handleReviewBooking = () => {
    dismissPopup();
    navigate("/bookings");
  };

  const currentNav =
    NAV_ITEMS.find((item) =>
      item.to === "/"
        ? location.pathname === "/"
        : location.pathname.startsWith(item.to)
    ) || NAV_ITEMS[0];

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="admin-shell">
      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="sidebar-brand">
          <div className="sidebar-logo">MSW</div>
          <div>
            <div className="sidebar-brand-title">Memon Samaj Wadi</div>
            <div className="sidebar-brand-sub">Committee Portal</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `nav-link ${isActive ? "active" : ""}`
              }
              onClick={() => setSidebarOpen(false)}
            >
              <span>{item.label}</span>
              {item.to === "/bookings" && pendingCount > 0 ? (
                <span
                  className="nav-badge-alert"
                  title={`${pendingCount} pending booking request(s)`}
                >
                  <span className="nav-red-dot" />
                  {pendingCount}
                </span>
              ) : item.phase !== "Active" ? (
                <span className="nav-phase-tag">{item.phase}</span>
              ) : null}
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          Role: Administrator &bull; TZ: Asia/Kolkata
        </div>
      </aside>

      <div className="main-wrapper">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="menu-toggle-btn"
              onClick={() => setSidebarOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
            >
              ☰
            </button>
            <h1 className="topbar-page-title">{currentNav.label}</h1>
          </div>

          <div className="topbar-right">
            <div className="admin-user-chip">
              <span className="admin-user-name">{user?.full_name}</span>
              <span className="admin-user-mobile">{user?.mobile_number}</span>
            </div>
            <button
              type="button"
              className="btn btn-danger-outline"
              onClick={handleLogout}
              disabled={loggingOut}
            >
              {loggingOut ? "Signing out..." : "Logout"}
            </button>
          </div>
        </header>

        <main className="main-content">
          <Outlet />
        </main>
      </div>

      {/* Live New Booking Pop-up Alert */}
      {popupBooking && (
        <div className="booking-toast" role="alert">
          <div className="booking-toast-head">
            <div className="booking-toast-title">
              <span className="booking-toast-dot" />
              <span>New Booking Request</span>
            </div>
            <button
              type="button"
              className="booking-toast-close"
              onClick={dismissPopup}
              aria-label="Dismiss notification"
            >
              &times;
            </button>
          </div>
          <div className="booking-toast-body">
            <strong>{popupBooking.booking_reference}</strong> &bull;{" "}
            {popupBooking.booking_date}
            <br />
            {popupBooking.customer_name} ({popupBooking.customer_mobile})
            <br />
            {popupBooking.function_type_display}
          </div>
          <div className="booking-toast-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleReviewBooking}
            >
              Review Booking
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={dismissPopup}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
