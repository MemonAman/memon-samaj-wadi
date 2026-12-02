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
import PaymentsPage from "./pages/PaymentsPage";
import ReceiptsPage from "./pages/ReceiptsPage";
import VerifyReceiptPage from "./pages/VerifyReceiptPage";
import ComingSoonPage from "./pages/ComingSoonPage";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/verify-receipt" element={<VerifyReceiptPage />} />
          <Route path="/verify-receipt/:code" element={<VerifyReceiptPage />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<AdminLayout />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/bookings" element={<BookingsPage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/payments" element={<PaymentsPage />} />
              <Route path="/receipts" element={<ReceiptsPage />} />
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
