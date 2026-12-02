/**
 * admin/src/App.tsx
 * Root Router for the Memon Samaj Wadi Admin Dashboard.
 */

import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./hooks/useAuth";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminLayout from "./layouts/AdminLayout";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import BookingsPage from "./pages/BookingsPage";
import CalendarPage from "./pages/CalendarPage";
import ComingSoonPage from "./pages/ComingSoonPage";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<AdminLayout />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/bookings" element={<BookingsPage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route
                path="/payments"
                element={
                  <ComingSoonPage
                    title="Payment Management"
                    phase="Phase 6"
                    description="Track Razorpay online transactions, record offline cash payments, and manage partial balances."
                  />
                }
              />
              <Route
                path="/receipts"
                element={
                  <ComingSoonPage
                    title="Receipts (Pavti)"
                    phase="Phase 7"
                    description="View, download, reprint, and verify official ReportLab PDF Pavtis and QR codes."
                  />
                }
              />
              <Route
                path="/users"
                element={
                  <ComingSoonPage
                    title="User Management"
                    phase="Phase 8"
                    description="Search registered customers by name or mobile number, inspect booking history, and manage access."
                  />
                }
              />
              <Route
                path="/reports"
                element={
                  <ComingSoonPage
                    title="Reports & Analytics"
                    phase="Phase 8"
                    description="Daily, monthly, and yearly booking & revenue reports with PDF/CSV export."
                  />
                }
              />
              <Route
                path="/settings"
                element={
                  <ComingSoonPage
                    title="Hall Settings"
                    phase="Phase 8"
                    description="Configure Samaj Wadi name, address, photos, capacity, pricing, advance rules, expiry hours, and logo."
                  />
                }
              />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
