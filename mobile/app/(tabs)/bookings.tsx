/**
 * mobile/app/(tabs)/bookings.tsx
 * Module 7: My Bookings — filterable list of customer's bookings with pull-to-refresh.
 */

import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { BookingItem, bookingService } from "../../services/bookingService";
import { extractMobileApiError } from "../../services/api";
import { StatusBadge } from "../../components/StatusBadge";
import { PrimaryButton } from "../../components/PrimaryButton";
import { Colors, Radius, Spacing } from "../../constants/theme";

const FILTER_TABS = [
  { key: "ALL", label: "All" },
  { key: "PENDING", label: "Pending" },
  { key: "APPROVED", label: "Approved" },
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "HISTORY", label: "Rejected / Cancelled" },
] as const;

export default function BookingsTabScreen() {
  const router = useRouter();
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [filter, setFilter] = useState<(typeof FILTER_TABS)[number]["key"]>("ALL");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBookings = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const list = await bookingService.getMyBookings();
      setBookings(list);
    } catch (err) {
      setError(extractMobileApiError(err, "Failed to load your bookings."));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadBookings(false);
    }, [loadBookings])
  );

  const filteredBookings = bookings.filter((b) => {
    if (filter === "ALL") return true;
    if (filter === "HISTORY") {
      return (
        b.status === "REJECTED" ||
        b.status === "CANCELLED" ||
        b.status === "EXPIRED"
      );
    }
    return b.status === filter;
  });

  return (
    <View style={styles.container}>
      {/* Filter Pills */}
      <View style={styles.filterBar}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={FILTER_TABS}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.filterList}
          renderItem={({ item }) => {
            const active = item.key === filter;
            return (
              <TouchableOpacity
                onPress={() => setFilter(item.key)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text
                  style={[
                    styles.filterText,
                    active && styles.filterTextActive,
                  ]}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      {loading && bookings.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredBookings}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadBookings(true)}
              colors={[Colors.primary]}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Ionicons
                name="calendar-clear-outline"
                size={36}
                color={Colors.primary}
              />
              <Text style={styles.emptyTitle}>No Bookings Found</Text>
              <Text style={styles.emptySub}>
                {filter === "ALL"
                  ? "You have not submitted any hall booking requests yet."
                  : `No bookings under "${filter}" status.`}
              </Text>
              <PrimaryButton
                title="Check Availability Calendar"
                onPress={() => router.push("/(tabs)/calendar")}
                style={{ marginTop: 14, width: "100%" }}
              />
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              activeOpacity={0.85}
              style={styles.bookingCard}
              onPress={() =>
                router.push({
                  pathname: "/booking/[id]",
                  params: { id: String(item.id) },
                })
              }
            >
              <View style={styles.cardTop}>
                <Text style={styles.refText}>{item.booking_reference}</Text>
                <StatusBadge label={item.status} type={item.status} />
              </View>

              <Text style={styles.dateText}>
                {item.booking_date} &bull; {item.function_type_display}
              </Text>

              <View style={styles.cardBottom}>
                <StatusBadge
                  label={item.payment_status}
                  type={item.payment_status}
                />
                <Text style={styles.amountText}>
                  ₹{Number(item.total_amount).toLocaleString("en-IN")}
                </Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  filterBar: {
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    paddingVertical: 10,
  },
  filterList: {
    paddingHorizontal: Spacing.md,
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceMuted,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterPillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  filterText: {
    fontSize: 13,
    fontWeight: "600",
    color: Colors.textSecondary,
  },
  filterTextActive: {
    color: Colors.white,
  },
  errorBanner: {
    margin: Spacing.md,
    backgroundColor: Colors.dangerBg,
    padding: 12,
    borderRadius: Radius.md,
  },
  errorText: {
    color: Colors.danger,
    fontWeight: "600",
  },
  centerBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  listContent: {
    padding: Spacing.md,
    gap: 12,
    paddingBottom: Spacing.xl,
  },
  bookingCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  refText: {
    fontSize: 16,
    fontWeight: "800",
    color: Colors.primaryDark,
  },
  dateText: {
    marginTop: 6,
    fontSize: 14,
    fontWeight: "600",
    color: Colors.textSecondary,
  },
  cardBottom: {
    marginTop: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  amountText: {
    fontSize: 15,
    fontWeight: "800",
    color: Colors.text,
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
    marginTop: 24,
  },
  emptyTitle: {
    marginTop: 10,
    fontSize: 17,
    fontWeight: "700",
    color: Colors.text,
  },
  emptySub: {
    marginTop: 4,
    fontSize: 13.5,
    color: Colors.textSecondary,
    textAlign: "center",
  },
});
