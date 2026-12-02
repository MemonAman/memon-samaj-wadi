/**
 * mobile/app/(tabs)/calendar.tsx
 * Module 4: Live Availability Calendar Screen.
 * Fetches month availability from backend, enforces date selection rules,
 * supports pull-to-refresh, and prepares selected date for Booking Form (Phase 5).
 */

import React, { useCallback, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { AvailabilityCalendar } from "../../components/AvailabilityCalendar";
import { PrimaryButton } from "../../components/PrimaryButton";
import {
  AvailabilityResponse,
  CalendarDayItem,
  hallService,
} from "../../services/hallService";
import { extractMobileApiError } from "../../services/api";
import { Colors, Radius, Spacing } from "../../constants/theme";

function formatMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export default function CalendarTabScreen() {
  const router = useRouter();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  const [data, setData] = useState<AvailabilityResponse | null>(null);
  const [selectedDay, setSelectedDay] = useState<CalendarDayItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const monthParam = formatMonth(year, month);

  const loadAvailability = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const res = await hallService.getAvailability(monthParam);
        setData(res);
        setSelectedDay((prev) => {
          if (!prev) return null;
          const match = res.days.find((d) => d.date === prev.date);
          return match && match.is_selectable ? match : null;
        });
      } catch (err) {
        setError(extractMobileApiError(err, "Failed to load availability."));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [monthParam]
  );

  useFocusEffect(
    useCallback(() => {
      loadAvailability(false);
    }, [loadAvailability])
  );

  const handlePrevMonth = () => {
    setSelectedDay(null);
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setSelectedDay(null);
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  };

  const handleContinueBooking = () => {
    if (!selectedDay) return;
    router.push({
      pathname: "/booking/create",
      params: {
        date: selectedDay.date,
        weekday: selectedDay.weekday,
        hallName: data?.hall.name || "Memon Samaj Wadi",
        bookingPrice: data?.hall.booking_price || "",
        advanceAmount: data?.hall.advance_amount || "",
      },
    });
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => loadAvailability(true)}
          colors={[Colors.primary]}
        />
      }
    >
      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <AvailabilityCalendar
        data={data}
        loading={loading}
        selectedDate={selectedDay?.date ?? null}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
        onRefresh={() => loadAvailability(true)}
        onSelectDay={(day) => setSelectedDay(day)}
      />

      {/* Selected Date Summary Card */}
      <View style={styles.selectionCard}>
        {selectedDay ? (
          <>
            <View style={styles.selectedHeader}>
              <View>
                <Text style={styles.selectedLabel}>Selected Date</Text>
                <Text style={styles.selectedDate}>
                  {selectedDay.date} ({selectedDay.weekday})
                </Text>
              </View>
              <View style={styles.availPill}>
                <Text style={styles.availPillText}>Available</Text>
              </View>
            </View>

            <Text style={styles.infoNote}>
              24-hour reservation &bull; Hall Charge: ₹
              {Number(data?.hall.booking_price || 0).toLocaleString("en-IN")} &bull;
              Advance: ₹
              {Number(data?.hall.advance_amount || 0).toLocaleString("en-IN")}
            </Text>

            <PrimaryButton
              title="Proceed with Selected Date"
              onPress={handleContinueBooking}
              style={{ marginTop: 12 }}
            />
          </>
        ) : (
          <View>
            <Text style={styles.emptyTitle}>Select an Available Green Date</Text>
            <Text style={styles.emptySub}>
              Tap any green date above to choose it for your 24-hour Samaj Wadi
              booking. Red, yellow, and grey dates cannot be selected.
            </Text>
          </View>
        )}
      </View>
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
  errorBanner: {
    backgroundColor: Colors.dangerBg,
    borderRadius: Radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13.5,
    fontWeight: "600",
  },
  selectionCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  selectedHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  selectedLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: Colors.textMuted,
    textTransform: "uppercase",
  },
  selectedDate: {
    marginTop: 2,
    fontSize: 18,
    fontWeight: "800",
    color: Colors.primaryDark,
  },
  availPill: {
    backgroundColor: Colors.successBg,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  availPillText: {
    color: Colors.success,
    fontSize: 12,
    fontWeight: "700",
  },
  infoNote: {
    marginTop: 8,
    fontSize: 13,
    color: Colors.textSecondary,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: Colors.text,
  },
  emptySub: {
    marginTop: 4,
    fontSize: 13.5,
    color: Colors.textSecondary,
    lineHeight: 19,
  },
});
