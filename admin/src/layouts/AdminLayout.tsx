/**
 * admin/src/layouts/AdminLayout.tsx
 * Main dashboard shell with responsive sidebar and top header bar.
 */

import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", phase: "Active" },
  { to: "/bookings", label: "Bookings", phase: "Phase 5" },
  { to: "/calendar", label: "Calendar", phase: "Phase 4" },
  { to: "/payments", label: "Payments", phase: "Phase 6" },
  { to: "/receipts", label: "Receipts (Pavti)", phase: "Phase 7" },
  { to: "/users", label: "Users", phase: "Phase 8" },
  { to: "/reports", label: "Reports", phase: "Phase 8" },
  { to: "/settings", label: "Hall Settings", phase: "Phase 8" },
];

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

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
              {item.phase !== "Active" && (
                <span className="nav-phase-tag">{item.phase}</span>
              )}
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
    </div>
  );
}

