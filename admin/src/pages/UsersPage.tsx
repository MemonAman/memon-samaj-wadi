/**
 * admin/src/pages/UsersPage.tsx
 * Phase 8 Admin User Management:
 * - Search registered users by name, mobile, or email
 * - View customer booking counts & verified total spend
 * - Open detailed modal with full booking history & account suspend/reactivate controls
 */

import { useCallback, useEffect, useState } from "react";
import { userService } from "../services/userService";
import type { AdminUserItem } from "../services/userService";
import type { BookingRecord } from "../services/bookingService";
import { extractApiError } from "../services/api";

export default function UsersPage() {
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("CUSTOMER");
  const [activeFilter, setActiveFilter] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [selectedUser, setSelectedUser] = useState<AdminUserItem | null>(null);
  const [selectedBookings, setSelectedBookings] = useState<BookingRecord[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [updatingAccess, setUpdatingAccess] = useState(false);
  const [suspendReason, setSuspendReason] = useState("");

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await userService.listUsers({
        search: search.trim() || undefined,
        role: roleFilter,
        is_active: activeFilter,
      });
      setUsers(list);
    } catch (err) {
      setError(extractApiError(err, "Failed to load users."));
    } finally {
      setLoading(false);
    }
  }, [search, roleFilter, activeFilter]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const openUserDetail = async (item: AdminUserItem) => {
    setSelectedUser(item);
    setSelectedBookings([]);
    setSuspendReason("");
    setDetailLoading(true);
    setError(null);
    try {
      const detail = await userService.getUserDetail(item.id);
      setSelectedUser(detail.user);
      setSelectedBookings(detail.bookings);
    } catch (err) {
      setError(extractApiError(err, "Failed to load customer booking history."));
    } finally {
      setDetailLoading(false);
    }
  };

  const handleToggleAccess = async (nextActive: boolean) => {
    if (!selectedUser) return;
    setUpdatingAccess(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await userService.setUserActive(
        selectedUser.id,
        nextActive,
        suspendReason.trim()
      );
      setSelectedUser(res.user);
      setSuccessMsg(res.message);
      setSuspendReason("");
      await loadUsers();
    } catch (err) {
      setError(extractApiError(err, "Failed to update user status."));
    } finally {
      setUpdatingAccess(false);
    }
  };

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}
      {successMsg && <div className="alert alert-success">{successMsg}</div>}

      <div className="card">
        <div className="bookings-filters">
          <div className="filter-field filter-field-grow">
            <label htmlFor="searchUsers" className="form-label">
              Search Users (Name / Mobile Number / Email)
            </label>
            <input
              id="searchUsers"
              type="text"
              className="form-input"
              placeholder="e.g. Memon Aman or +9198..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="filter-field">
            <label htmlFor="roleFilter" className="form-label">
              Role
            </label>
            <select
              id="roleFilter"
              className="form-input"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="CUSTOMER">Customers</option>
              <option value="ADMIN">Administrators</option>
              <option value="ALL">All Roles</option>
            </select>
          </div>

          <div className="filter-field">
            <label htmlFor="activeFilter" className="form-label">
              Account Status
            </label>
            <select
              id="activeFilter"
              className="form-input"
              value={activeFilter}
              onChange={(e) => setActiveFilter(e.target.value)}
            >
              <option value="ALL">All Accounts</option>
              <option value="true">Active Only</option>
              <option value="false">Suspended Only</option>
            </select>
          </div>

          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setSearch("");
              setRoleFilter("CUSTOMER");
              setActiveFilter("ALL");
            }}
          >
            Reset
          </button>
        </div>

        <div className="blocks-table-wrap">
          {loading ? (
            <p className="form-hint" style={{ padding: "18px 0" }}>
              Loading registered users...
            </p>
          ) : users.length === 0 ? (
            <p className="form-hint" style={{ padding: "18px 0" }}>
              No users match your search filter.
            </p>
          ) : (
            <table className="admin-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Bookings (Confirmed)</th>
                  <th>Total Paid</th>
                  <th>Last Event Date</th>
                  <th>Account Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <div>
                        <strong>{u.full_name}</strong>
                      </div>
                      <div className="form-hint">{u.mobile_number}</div>
                      {u.email && <div className="form-hint">{u.email}</div>}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          u.role === "ADMIN" ? "badge-gold" : "badge-muted"
                        }`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td>
                      {u.bookings_count} ({u.confirmed_count} confirmed)
                    </td>
                    <td>₹{Number(u.total_spent).toLocaleString("en-IN")}</td>
                    <td>{u.last_booking_date || "—"}</td>
                    <td>
                      <span
                        className={`badge ${
                          u.is_active ? "badge-success" : "badge-muted"
                        }`}
                      >
                        {u.is_active ? "ACTIVE" : "SUSPENDED"}
                      </span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => openUserDetail(u)}
                      >
                        View History
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* User Detail & Booking History Modal */}
      {selectedUser && (
        <div
          className="modal-backdrop"
          onClick={() => !updatingAccess && setSelectedUser(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h2 className="modal-title">{selectedUser.full_name}</h2>
                <div className="form-hint">
                  {selectedUser.mobile_number} &bull; {selectedUser.role}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setSelectedUser(null)}
              >
                Close
              </button>
            </div>

            <div className="modal-body">
              <div className="detail-grid" style={{ marginBottom: 16 }}>
                <div className="detail-kv">
                  <strong>Email:</strong> {selectedUser.email || "Not provided"}
                </div>
                <div className="detail-kv">
                  <strong>Joined:</strong>{" "}
                  {new Date(selectedUser.created_at).toLocaleDateString("en-IN")}
                </div>
                <div className="detail-kv">
                  <strong>Address:</strong>{" "}
                  {selectedUser.address || "Not provided"}
                </div>
                <div className="detail-kv">
                  <strong>Total Paid:</strong> ₹
                  {Number(selectedUser.total_spent).toLocaleString("en-IN")}
                </div>
              </div>

              <div className="action-box" style={{ marginBottom: 18 }}>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                  }}
                >
                  <div>
                    <strong>Access Control:</strong>{" "}
                    <span
                      className={`badge ${
                        selectedUser.is_active ? "badge-success" : "badge-muted"
                      }`}
                    >
                      {selectedUser.is_active ? "ACTIVE" : "SUSPENDED"}
                    </span>
                  </div>

                  {selectedUser.is_active ? (
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <input
                        type="text"
                        className="form-input"
                        style={{ width: 220, padding: "6px 10px" }}
                        placeholder="Optional suspension reason"
                        value={suspendReason}
                        onChange={(e) => setSuspendReason(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        disabled={updatingAccess}
                        onClick={() => handleToggleAccess(false)}
                      >
                        Suspend Account
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={updatingAccess}
                      onClick={() => handleToggleAccess(true)}
                    >
                      Reactivate Account
                    </button>
                  )}
                </div>
              </div>

              <h3 style={{ fontSize: "0.98rem", fontWeight: 700, marginBottom: 10 }}>
                Booking History ({selectedBookings.length})
              </h3>

              {detailLoading ? (
                <p className="form-hint">Loading booking history...</p>
              ) : selectedBookings.length === 0 ? (
                <p className="form-hint">This user has not placed any bookings yet.</p>
              ) : (
                <div className="blocks-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Reference</th>
                        <th>Event Date</th>
                        <th>Function</th>
                        <th>Status</th>
                        <th>Paid / Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedBookings.map((b) => (
                        <tr key={b.id}>
                          <td>
                            <strong>{b.booking_reference}</strong>
                          </td>
                          <td>{b.booking_date}</td>
                          <td>{b.function_type_display}</td>
                          <td>
                            <span className={`status-pill status-${b.status}`}>
                              {b.status}
                            </span>
                          </td>
                          <td>
                            ₹{Number(b.amount_paid).toLocaleString("en-IN")} / ₹
                            {Number(b.total_amount).toLocaleString("en-IN")}
                          </td>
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
