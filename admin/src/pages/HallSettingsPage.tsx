/**
 * admin/src/pages/HallSettingsPage.tsx
 * Phase 8 Hall Settings:
 * - Configure Samaj Wadi name, address, description, capacity, booking price,
 *   advance amount, confirmation policy, pending expiry hours, contact info,
 *   payment & cancellation terms, and Samaj Logo upload.
 * - Manage Hall Gallery photos shown on the mobile Home screen.
 */

import React, { useCallback, useEffect, useState } from "react";
import { hallSettingsService } from "../services/hallSettingsService";
import type { HallSettingsRecord } from "../services/hallSettingsService";
import { extractApiError } from "../services/api";

export default function HallSettingsPage() {
  const [hall, setHall] = useState<HallSettingsRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Settings fields
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [description, setDescription] = useState("");
  const [capacity, setCapacity] = useState("500");
  const [bookingPrice, setBookingPrice] = useState("0.00");
  const [advanceAmount, setAdvanceAmount] = useState("0.00");
  const [confirmationPolicy, setConfirmationPolicy] = useState<"ADVANCE" | "FULL">("ADVANCE");
  const [pendingExpiryHours, setPendingExpiryHours] = useState("24");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [paymentRules, setPaymentRules] = useState("");
  const [cancellationRules, setCancellationRules] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);

  // Gallery upload state
  const [galleryFile, setGalleryFile] = useState<File | null>(null);
  const [galleryCaption, setGalleryCaption] = useState("");
  const [galleryPrimary, setGalleryPrimary] = useState(false);

  const populateForm = (h: HallSettingsRecord) => {
    setHall(h);
    setName(h.name);
    setAddress(h.address);
    setDescription(h.description || "");
    setCapacity(String(h.capacity));
    setBookingPrice(String(h.booking_price));
    setAdvanceAmount(String(h.advance_amount));
    setConfirmationPolicy(h.confirmation_policy);
    setPendingExpiryHours(String(h.pending_expiry_hours));
    setContactPhone(h.contact_phone || "");
    setContactEmail(h.contact_email || "");
    setPaymentRules(h.payment_rules || "");
    setCancellationRules(h.cancellation_rules || "");
    setLogoFile(null);
    setRemoveLogo(false);
  };

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await hallSettingsService.getHallSettings();
      populateForm(data);
    } catch (err) {
      setError(extractApiError(err, "Failed to load hall settings."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await hallSettingsService.updateHallSettings({
        name: name.trim(),
        address: address.trim(),
        description: description.trim(),
        capacity: Number(capacity) || 500,
        booking_price: bookingPrice,
        advance_amount: advanceAmount,
        confirmation_policy: confirmationPolicy,
        pending_expiry_hours: Number(pendingExpiryHours) || 24,
        payment_rules: paymentRules,
        cancellation_rules: cancellationRules,
        contact_phone: contactPhone.trim(),
        contact_email: contactEmail.trim(),
        logoFile,
        removeLogo,
      });
      populateForm(res.hall);
      setSuccessMsg(res.message);
    } catch (err) {
      setError(extractApiError(err, "Could not save hall settings."));
    } finally {
      setSaving(false);
    }
  };

  const handleUploadGallery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!galleryFile) {
      setError("Please select an image file first.");
      return;
    }
    setUploadingPhoto(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await hallSettingsService.uploadGalleryImage(
        galleryFile,
        galleryCaption.trim(),
        galleryPrimary
      );
      setSuccessMsg(res.message);
      setGalleryFile(null);
      setGalleryCaption("");
      setGalleryPrimary(false);
      await loadSettings();
    } catch (err) {
      setError(extractApiError(err, "Failed to upload hall gallery image."));
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSetPrimary = async (imageId: number) => {
    setError(null);
    try {
      await hallSettingsService.setPrimaryGalleryImage(imageId);
      setSuccessMsg("Primary hall image updated.");
      await loadSettings();
    } catch (err) {
      setError(extractApiError(err, "Could not update primary image."));
    }
  };

  const handleDeletePhoto = async (imageId: number) => {
    setError(null);
    try {
      await hallSettingsService.deleteGalleryImage(imageId);
      setSuccessMsg("Hall gallery photo deleted.");
      await loadSettings();
    } catch (err) {
      setError(extractApiError(err, "Could not delete gallery photo."));
    }
  };

  if (loading && !hall) {
    return (
      <div className="card">
        <p className="form-hint">Loading Samaj Wadi settings...</p>
      </div>
    );
  }

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}
      {successMsg && <div className="alert alert-success">{successMsg}</div>}

      <form className="card" style={{ marginBottom: 24 }} onSubmit={handleSaveSettings}>
        <div className="chart-header">
          <div>
            <h2 style={{ fontSize: "1.1rem", fontWeight: 700 }}>
              Samaj Wadi Properties, Pricing &amp; Policies
            </h2>
            <p className="form-hint">
              Changes immediately update the Mobile App Home screen, new booking quotes, and Official Pavtis.
            </p>
          </div>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? "Saving Settings..." : "Save Hall Settings"}
          </button>
        </div>

        {/* Samaj Logo Upload */}
        <div className="form-group">
          <label className="form-label">Samaj Official Logo (Printed on PDF Pavti)</label>
          <div className="logo-preview-box">
            {hall?.samaj_logo_url && !removeLogo ? (
              <img
                src={hall.samaj_logo_url}
                alt="Samaj Logo"
                className="logo-preview-img"
              />
            ) : (
              <div
                className="logo-preview-img"
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontWeight: 800,
                  color: "var(--color-primary)",
                }}
              >
                MSW
              </div>
            )}
            <div style={{ flex: 1 }}>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setLogoFile(f);
                  if (f) setRemoveLogo(false);
                }}
              />
              {logoFile && (
                <div className="form-hint" style={{ marginTop: 4 }}>
                  Selected: {logoFile.name}
                </div>
              )}
            </div>
            {hall?.samaj_logo_url && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setRemoveLogo((prev) => !prev);
                  setLogoFile(null);
                }}
              >
                {removeLogo ? "Keep Current Logo" : "Remove Logo"}
              </button>
            )}
          </div>
        </div>

        <div className="settings-form-grid">
          <div className="form-group">
            <label htmlFor="hallName" className="form-label">
              Hall / Samaj Wadi Name *
            </label>
            <input
              id="hallName"
              type="text"
              className="form-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="hallCapacity" className="form-label">
              Guest Capacity *
            </label>
            <input
              id="hallCapacity"
              type="number"
              min={1}
              className="form-input"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="hallPrice" className="form-label">
              Full 24-Hour Booking Price (INR) *
            </label>
            <input
              id="hallPrice"
              type="number"
              step="0.01"
              min={0}
              className="form-input"
              value={bookingPrice}
              onChange={(e) => setBookingPrice(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="hallAdvance" className="form-label">
              Advance Deposit Required (INR) *
            </label>
            <input
              id="hallAdvance"
              type="number"
              step="0.01"
              min={0}
              className="form-input"
              value={advanceAmount}
              onChange={(e) => setAdvanceAmount(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="confPolicy" className="form-label">
              Auto-Confirmation Policy
            </label>
            <select
              id="confPolicy"
              className="form-input"
              value={confirmationPolicy}
              onChange={(e) =>
                setConfirmationPolicy(e.target.value as "ADVANCE" | "FULL")
              }
            >
              <option value="ADVANCE">Confirm on Advance Payment</option>
              <option value="FULL">Confirm on Full Payment</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="expiryHours" className="form-label">
              Pending Request Expiry (Hours) *
            </label>
            <input
              id="expiryHours"
              type="number"
              min={1}
              max={720}
              className="form-input"
              value={pendingExpiryHours}
              onChange={(e) => setPendingExpiryHours(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="contactPhone" className="form-label">
              Office Contact Phone
            </label>
            <input
              id="contactPhone"
              type="text"
              className="form-input"
              placeholder="+91..."
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="contactEmail" className="form-label">
              Office Contact Email
            </label>
            <input
              id="contactEmail"
              type="email"
              className="form-input"
              placeholder="committee@example.com"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="hallAddress" className="form-label">
            Hall Address *
          </label>
          <textarea
            id="hallAddress"
            rows={2}
            className="form-input"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            required
          />
        </div>

        <div className="form-group">
          <label htmlFor="hallDesc" className="form-label">
            Hall Overview / Facilities Description
          </label>
          <textarea
            id="hallDesc"
            rows={3}
            className="form-input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div className="settings-form-grid">
          <div className="form-group">
            <label htmlFor="payRules" className="form-label">
              Payment Rules (Displayed to Customers)
            </label>
            <textarea
              id="payRules"
              rows={3}
              className="form-input"
              value={paymentRules}
              onChange={(e) => setPaymentRules(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="cancelRules" className="form-label">
              Cancellation &amp; Refund Policy
            </label>
            <textarea
              id="cancelRules"
              rows={3}
              className="form-input"
              value={cancellationRules}
              onChange={(e) => setCancellationRules(e.target.value)}
            />
          </div>
        </div>
      </form>

      {/* Hall Gallery Photos Section */}
      <div className="card">
        <h3 style={{ fontSize: "1.05rem", fontWeight: 700, marginBottom: 6 }}>
          Hall Gallery Photos ({hall?.images.length ?? 0})
        </h3>
        <p className="form-hint" style={{ marginBottom: 16 }}>
          Upload photos of the main hall, dining area, or stage for the Customer Mobile App Home screen.
        </p>

        <form onSubmit={handleUploadGallery} className="bookings-filters">
          <div className="filter-field">
            <label htmlFor="galleryFile" className="form-label">
              Photo File *
            </label>
            <input
              id="galleryFile"
              type="file"
              accept="image/*"
              onChange={(e) => setGalleryFile(e.target.files?.[0] || null)}
            />
          </div>

          <div className="filter-field filter-field-grow">
            <label htmlFor="galleryCaption" className="form-label">
              Caption (Optional)
            </label>
            <input
              id="galleryCaption"
              type="text"
              className="form-input"
              placeholder="e.g. Main Banquet Hall"
              value={galleryCaption}
              onChange={(e) => setGalleryCaption(e.target.value)}
            />
          </div>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: "0.86rem",
              paddingBottom: 8,
            }}
          >
            <input
              type="checkbox"
              checked={galleryPrimary}
              onChange={(e) => setGalleryPrimary(e.target.checked)}
            />
            Set as Primary
          </label>

          <button
            type="submit"
            className="btn btn-primary"
            disabled={uploadingPhoto || !galleryFile}
          >
            {uploadingPhoto ? "Uploading..." : "+ Upload Photo"}
          </button>
        </form>

        {!hall || hall.images.length === 0 ? (
          <p className="form-hint">No gallery photos uploaded yet.</p>
        ) : (
          <div className="gallery-grid">
            {hall.images.map((img) => (
              <div key={img.id} className="gallery-card">
                <img
                  src={img.image_url}
                  alt={img.caption || "Hall photo"}
                  className="gallery-thumb"
                />
                <div className="gallery-body">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 6,
                    }}
                  >
                    <strong style={{ fontSize: "0.86rem" }}>
                      {img.caption || `Photo #${img.id}`}
                    </strong>
                    {img.is_primary && (
                      <span className="badge badge-gold">Primary</span>
                    )}
                  </div>
                  <div className="gallery-actions">
                    {!img.is_primary && (
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => handleSetPrimary(img.id)}
                      >
                        Make Primary
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-danger-outline btn-sm"
                      onClick={() => handleDeletePhoto(img.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
