/**
 * mobile/app/booking/[id].tsx
 * Module 6: Booking Confirmation & Full Detail Screen.
 */

import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { BookingItem, bookingService } from "../../services/bookingService";
import { PaymentRecordItem, paymentService } from "../../services/paymentService";
import { extractMobileApiError } from "../../services/api";
import { StatusBadge } from "../../components/StatusBadge";
import { PrimaryButton } from "../../components/PrimaryButton";
import { Colors, Radius, Spacing } from "../../constants/theme";

function getStatusNotice(status: string): string {
  switch (status) {
    case "PENDING":
      return "Your request is awaiting Samaj administrator approval. Submitting a request does NOT confirm the booking yet.";
    case "APPROVED":
      return "Your request is approved! Complete the required payment (online via Razorpay or cash at the Samaj office) to confirm your booking.";
    case "CONFIRMED":
      return "Your booking is CONFIRMED! Tap below to view, download, or share your official PDF Pavti.";
    case "REJECTED":
      return "This booking request was rejected by the Samaj administrator and the date has been released.";
    case "CANCELLED":
      return "This booking was cancelled and the date has been released.";
    case "EXPIRED":
      return "This pending request expired without approval and the date was released.";
    default:
      return "";
  }
}

export default function BookingDetailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; created?: string }>();
  const bookingId = Number(params.id);
  const justCreated = params.created === "1";

  const [booking, setBooking] = useState<BookingItem | null>(null);
  const [payments, setPayments] = useState<PaymentRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDetail = useCallback(
    async (isRefresh = false) => {
      if (!bookingId) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [data, payRes] = await Promise.all([
          bookingService.getBookingDetail(bookingId),
          paymentService.getBookingPayments(bookingId),
        ]);
        setBooking(data);
        setPayments(payRes.payments);
      } catch (err) {
        setError(extractMobileApiError(err, "Failed to load booking details."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [bookingId]
  );

  useFocusEffect(
    useCallback(() => {
      loadDetail(false);
    }, [loadDetail])
  );

  const handleCancel = () => {
    if (!booking) return;
    Alert.alert(
      "Cancel Booking Request?",
      `Are you sure you want to cancel ${booking.booking_reference} for ${booking.booking_date}? The date will be released immediately.`,
      [
        { text: "Keep Request", style: "cancel" },
        {
          text: "Yes, Cancel",
          style: "destructive",
          onPress: async () => {
            setCancelling(true);
            try {
              const updated = await bookingService.cancelBooking(
                booking.id,
                "Cancelled by customer from mobile app"
              );
              setBooking(updated);
            } catch (err) {
              Alert.alert("Cannot Cancel", extractMobileApiError(err));
            } finally {
              setCancelling(false);
            }
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() =>
            justCreated ? router.replace("/(tabs)/bookings") : router.back()
          }
          style={styles.backBtn}
        >
          <Ionicons name="arrow-back" size={22} color={Colors.white} />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Booking Details</Text>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadDetail(true)}
            colors={[Colors.primary]}
          />
        }
      >
        {loading && !booking ? (
          <View style={styles.loaderBox}>
            <ActivityIndicator size="large" color={Colors.primary} />
          </View>
        ) : error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : booking ? (
          <>
            {justCreated ? (
              <View style={styles.submittedBanner}>
                <Ionicons
                  name="checkmark-circle"
                  size={24}
                  color={Colors.success}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.submittedTitle}>
                    Request Submitted Successfully
                  </Text>
                  <Text style={styles.submittedSub}>
                    Reference: {booking.booking_reference}
                  </Text>
                </View>
              </View>
            ) : null}

            {/* Reference & Status Hero */}
            <View style={styles.heroCard}>
              <Text style={styles.refLabel}>Booking Reference</Text>
              <Text style={styles.refValue}>{booking.booking_reference}</Text>

              <View style={styles.badgesRow}>
                <StatusBadge label={booking.status} type={booking.status} />
                <StatusBadge
                  label={`Payment: ${booking.payment_status}`}
                  type={booking.payment_status}
                />
              </View>

              <Text style={styles.statusNotice}>
                {getStatusNotice(booking.status)}
              </Text>
            </View>

            {/* Event & Hall Details */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Event &amp; Hall Information</Text>
              <DetailRow label="Hall" value={booking.hall_name} />
              <DetailRow
                label="Booking Date"
                value={`${booking.booking_date} (24 Hours)`}
              />
              <DetailRow
                label="Function Type"
                value={booking.function_type_display}
              />
              {booking.function_description ? (
                <DetailRow
                  label="Function Details"
                  value={booking.function_description}
                />
              ) : null}
            </View>

            {/* Customer Details */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Customer Details</Text>
              <DetailRow label="Full Name" value={booking.customer_name} />
              <DetailRow label="Mobile" value={booking.customer_mobile} />
              {booking.customer_address ? (
                <DetailRow label="Address" value={booking.customer_address} />
              ) : null}
            </View>

            {/* Payment Breakdown */}
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Payment Summary</Text>
              <DetailRow
                label="Total Charge"
                value={`₹${Number(booking.total_amount).toLocaleString("en-IN")}`}
              />
              <DetailRow
                label="Required Advance"
                value={`₹${Number(booking.advance_amount_required).toLocaleString("en-IN")}`}
              />
              <DetailRow
                label="Amount Paid"
                value={`₹${Number(booking.amount_paid).toLocaleString("en-IN")}`}
              />
              <DetailRow
                label="Remaining Balance"
                value={`₹${Number(booking.balance_amount).toLocaleString("en-IN")}`}
              />
            </View>

            {/* Payment History */}
            {payments.length > 0 ? (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Payment History</Text>
                {payments.map((p) => (
                  <View key={p.id} style={styles.detailRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.detailLabel}>
                        {p.payment_method_display} ({p.payment_status})
                      </Text>
                      <Text style={{ fontSize: 11.5, color: Colors.textMuted }}>
                        {p.razorpay_payment_id || p.payment_reference || p.created_at.slice(0, 10)}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end", gap: 4 }}>
                      <Text style={styles.detailValue}>
                        ₹{Number(p.amount).toLocaleString("en-IN")}
                      </Text>
                      {p.payment_method === "ONLINE" &&
                      p.payment_status === "PENDING" ? (
                        <TouchableOpacity
                          onPress={async () => {
                            try {
                              const res = await paymentService.syncPaymentStatus(
                                p.id
                              );
                              Alert.alert("Payment Status", res.message);
                              loadDetail(true);
                            } catch (err) {
                              Alert.alert(
                                "Check Failed",
                                extractMobileApiError(err)
                              );
                            }
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: "700",
                              color: Colors.primary,
                            }}
                          >
                            Check Status
                          </Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            ) : null}

            {/* Reasons / Audit info */}
            {booking.rejection_reason ? (
              <View style={styles.reasonCard}>
                <Text style={styles.reasonTitle}>Rejection Reason</Text>
                <Text style={styles.reasonBody}>{booking.rejection_reason}</Text>
              </View>
            ) : null}

            {booking.cancellation_reason ? (
              <View style={styles.reasonCard}>
                <Text style={styles.reasonTitle}>Cancellation Reason</Text>
                <Text style={styles.reasonBody}>
                  {booking.cancellation_reason}
                </Text>
              </View>
            ) : null}

            {/* Action Buttons */}
            {booking.status === "CONFIRMED" ? (
              <PrimaryButton
                title="View / Download Official Pavti"
                onPress={() =>
                  router.push({
                    pathname: "/booking/receipt/[id]",
                    params: { id: String(booking.id) },
                  })
                }
              />
            ) : null}

            {(booking.status === "APPROVED" || booking.status === "CONFIRMED") &&
            Number(booking.balance_amount) > 0 ? (
              <PrimaryButton
                title="Make Payment (Online / Office Info)"
                onPress={() =>
                  router.push({
                    pathname: "/booking/pay/[id]",
                    params: { id: String(booking.id) },
                  })
                }
              />
            ) : null}

            {(booking.status === "PENDING" ||
              booking.status === "APPROVED") && (
              <PrimaryButton
                title="Cancel Booking Request"
                variant="danger"
                onPress={handleCancel}
                loading={cancelling}
              />
            )}

            {justCreated ? (
              <PrimaryButton
                title="View All My Bookings"
                variant="outline"
                onPress={() => router.replace("/(tabs)/bookings")}
              />
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  topBar: {
    backgroundColor: Colors.primaryDark,
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  backBtn: {
    padding: 4,
  },
  topBarTitle: {
    color: Colors.white,
    fontSize: 18,
    fontWeight: "700",
  },
  scrollContent: {
    padding: Spacing.md,
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  loaderBox: {
    paddingVertical: 40,
    alignItems: "center",
  },
  errorCard: {
    backgroundColor: Colors.dangerBg,
    borderRadius: Radius.md,
    padding: Spacing.md,
  },
  errorText: {
    color: Colors.danger,
    fontWeight: "600",
  },
  submittedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: Colors.successBg,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: "#BBF7D0",
  },
  submittedTitle: {
    color: Colors.success,
    fontSize: 15,
    fontWeight: "800",
  },
  submittedSub: {
    color: Colors.text,
    fontSize: 13,
    fontWeight: "600",
  },
  heroCard: {
    backgroundColor: Colors.primaryDark,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderLeftWidth: 4,
    borderLeftColor: Colors.gold,
  },
  refLabel: {
    color: Colors.gold,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  refValue: {
    marginTop: 4,
    color: Colors.white,
    fontSize: 22,
    fontWeight: "800",
  },
  badgesRow: {
    marginTop: 12,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  statusNotice: {
    marginTop: 12,
    color: "rgba(255,255,255,0.88)",
    fontSize: 13,
    lineHeight: 19,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.primaryDark,
    marginBottom: 10,
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: Colors.surfaceMuted,
    gap: 12,
  },
  detailLabel: {
    fontSize: 13,
    color: Colors.textMuted,
    fontWeight: "600",
  },
  detailValue: {
    fontSize: 13.5,
    color: Colors.text,
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "right",
  },
  reasonCard: {
    backgroundColor: Colors.dangerBg,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  reasonTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: Colors.danger,
  },
  reasonBody: {
    marginTop: 4,
    fontSize: 13.5,
    color: Colors.text,
  },
});
