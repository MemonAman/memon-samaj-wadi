/**
 * mobile/app/(tabs)/index.tsx
 * Module 3: Home Screen — live Memon Samaj Wadi info, gallery images,
 * current month availability summary, booking instructions, and contact info.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../hooks/useAuth";
import {
  AvailabilityResponse,
  HallDetails,
  hallService,
} from "../../services/hallService";
import { extractMobileApiError } from "../../services/api";
import { PrimaryButton } from "../../components/PrimaryButton";
import { Colors, Radius, Spacing } from "../../constants/theme";

function getCurrentMonthParam(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export default function HomeScreen() {
  const { user } = useAuth();
  const router = useRouter();

  const [hall, setHall] = useState<HallDetails | null>(null);
  const [availability, setAvailability] = useState<AvailabilityResponse | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadHomeData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const [hallData, availData] = await Promise.all([
        hallService.getHallDetails(),
        hallService.getAvailability(getCurrentMonthParam()),
      ]);
      setHall(hallData);
      setAvailability(availData);
    } catch (err) {
      setError(extractMobileApiError(err, "Could not load Samaj Wadi details."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadHomeData(false);
  }, [loadHomeData]);

  const handleCall = (phone: string) => {
    if (!phone) return;
    Linking.openURL(`tel:${phone}`).catch(() => {});
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadHomeData(true)}
          colors={[Colors.primary]}
        />
      }
    >
      {/* Branding Hero */}
      <View style={styles.heroCard}>
        <Text style={styles.greeting}>
          Assalamu Alaikum, {user?.full_name || "Guest"}
        </Text>
        <Text style={styles.heroTitle}>
          {hall?.name || "Memon Samaj Wadi"}
        </Text>
        <Text style={styles.heroSubtitle}>
          {hall?.description ||
            "Official community hall booking platform — 24-hour reservation per calendar date."}
        </Text>

        {hall ? (
          <View style={styles.metaRow}>
            <View style={styles.metaPill}>
              <Ionicons name="people-outline" size={14} color={Colors.gold} />
              <Text style={styles.metaPillText}>
                Capacity: {hall.capacity} Guests
              </Text>
            </View>
            <View style={styles.metaPill}>
              <Ionicons name="time-outline" size={14} color={Colors.gold} />
              <Text style={styles.metaPillText}>24-Hour Booking</Text>
            </View>
          </View>
        ) : null}
      </View>

      {error ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => loadHomeData(false)}>
            <Text style={styles.retryLink}>Tap to retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading && !hall ? (
        <View style={styles.loaderBox}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : null}

      {/* Hall Images Gallery */}
      {hall && hall.images.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.galleryRow}
        >
          {hall.images.map((img) => (
            <View key={img.id} style={styles.galleryItem}>
              <Image source={{ uri: img.image_url }} style={styles.galleryImg} />
              {img.caption ? (
                <Text style={styles.galleryCaption}>{img.caption}</Text>
              ) : null}
            </View>
          ))}
        </ScrollView>
      ) : hall ? (
        <View style={styles.galleryPlaceholder}>
          <Ionicons name="business-outline" size={32} color={Colors.primary} />
          <Text style={styles.galleryPlaceholderText}>
            {hall.name} — Hall photos can be added via Admin Settings
          </Text>
        </View>
      ) : null}

      {/* Live Availability & Pricing Summary */}
      {hall && availability ? (
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.sectionTitle}>
              {availability.month_name} Availability
            </Text>
            <View style={styles.availBadge}>
              <Text style={styles.availBadgeText}>
                {availability.summary.available} Days Open
              </Text>
            </View>
          </View>

          <View style={styles.pricingRow}>
            <View style={styles.priceBox}>
              <Text style={styles.priceLabel}>24-Hr Booking Charge</Text>
              <Text style={styles.priceValue}>
                ₹{Number(hall.booking_price).toLocaleString("en-IN")}
              </Text>
            </View>
            <View style={styles.priceBox}>
              <Text style={styles.priceLabel}>Required Advance</Text>
              <Text style={styles.priceValue}>
                ₹{Number(hall.advance_amount).toLocaleString("en-IN")}
              </Text>
            </View>
          </View>

          <PrimaryButton
            title="Book Now — Check Calendar"
            onPress={() => router.push("/(tabs)/calendar")}
            style={styles.actionBtn}
          />
          <PrimaryButton
            title="My Bookings"
            variant="outline"
            onPress={() => router.push("/(tabs)/bookings")}
          />
        </View>
      ) : null}

      {/* Booking Instructions */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Booking Instructions</Text>
        <Text style={styles.stepText}>
          1. Tap Book Now and choose an available green calendar date.
        </Text>
        <Text style={styles.stepText}>
          2. Submit your function details — submitting a request temporarily holds
          the date for {hall?.pending_expiry_hours ?? 24} hours pending Samaj
          admin approval.
        </Text>
        <Text style={styles.stepText}>
          3. Once approved, pay online (Razorpay) or cash at the Samaj office.
        </Text>
        <Text style={styles.stepText}>
          4. Receive your official PDF Pavti and share it via WhatsApp.
        </Text>
        {hall?.payment_rules ? (
          <Text style={styles.ruleNote}>Payment Policy: {hall.payment_rules}</Text>
        ) : null}
        {hall?.cancellation_rules ? (
          <Text style={styles.ruleNote}>
            Cancellation Policy: {hall.cancellation_rules}
          </Text>
        ) : null}
      </View>

      {/* Contact Information */}
      {hall ? (
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Samaj Office Contact</Text>
          <View style={styles.contactRow}>
            <Ionicons name="location-outline" size={18} color={Colors.primary} />
            <Text style={styles.contactText}>{hall.address}</Text>
          </View>
          {hall.contact_phone ? (
            <TouchableOpacity
              style={styles.contactRow}
              onPress={() => handleCall(hall.contact_phone)}
            >
              <Ionicons name="call-outline" size={18} color={Colors.primary} />
              <Text style={[styles.contactText, styles.contactLink]}>
                {hall.contact_phone} (Tap to call)
              </Text>
            </TouchableOpacity>
          ) : null}
          {hall.contact_email ? (
            <View style={styles.contactRow}>
              <Ionicons name="mail-outline" size={18} color={Colors.primary} />
              <Text style={styles.contactText}>{hall.contact_email}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.md,
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  heroCard: {
    backgroundColor: Colors.primaryDark,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderLeftWidth: 4,
    borderLeftColor: Colors.gold,
  },
  greeting: {
    color: Colors.gold,
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 4,
  },
  heroTitle: {
    color: Colors.white,
    fontSize: 22,
    fontWeight: "800",
  },
  heroSubtitle: {
    marginTop: 8,
    color: "rgba(255,255,255,0.85)",
    fontSize: 14,
    lineHeight: 20,
  },
  metaRow: {
    marginTop: 14,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  metaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(198,151,73,0.18)",
    borderWidth: 1,
    borderColor: Colors.gold,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.full,
  },
  metaPillText: {
    color: Colors.gold,
    fontSize: 12,
    fontWeight: "600",
  },
  errorCard: {
    backgroundColor: Colors.dangerBg,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13.5,
    fontWeight: "600",
  },
  retryLink: {
    marginTop: 6,
    color: Colors.primaryDark,
    fontWeight: "700",
    fontSize: 13,
  },
  loaderBox: {
    paddingVertical: 24,
    alignItems: "center",
  },
  galleryRow: {
    gap: 12,
  },
  galleryItem: {
    width: 240,
    borderRadius: Radius.md,
    overflow: "hidden",
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  galleryImg: {
    width: 240,
    height: 140,
  },
  galleryCaption: {
    padding: 8,
    fontSize: 12,
    color: Colors.textSecondary,
  },
  galleryPlaceholder: {
    backgroundColor: Colors.primarySoft,
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  galleryPlaceholderText: {
    fontSize: 12.5,
    color: Colors.primaryDark,
    textAlign: "center",
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.primaryDark,
    marginBottom: 8,
  },
  availBadge: {
    backgroundColor: Colors.successBg,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  availBadgeText: {
    color: Colors.success,
    fontSize: 12,
    fontWeight: "700",
  },
  pricingRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  priceBox: {
    flex: 1,
    backgroundColor: Colors.surfaceMuted,
    padding: 12,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  priceLabel: {
    fontSize: 11.5,
    color: Colors.textMuted,
    fontWeight: "600",
  },
  priceValue: {
    marginTop: 4,
    fontSize: 17,
    fontWeight: "800",
    color: Colors.primaryDark,
  },
  actionBtn: {
    marginBottom: 10,
  },
  stepText: {
    fontSize: 13.5,
    color: Colors.textSecondary,
    lineHeight: 20,
    marginBottom: 6,
  },
  ruleNote: {
    marginTop: 6,
    fontSize: 12.5,
    color: Colors.textMuted,
    fontStyle: "italic",
  },
  contactRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginTop: 8,
  },
  contactText: {
    flex: 1,
    fontSize: 14,
    color: Colors.textSecondary,
  },
  contactLink: {
    color: Colors.primary,
    fontWeight: "600",
  },
});
