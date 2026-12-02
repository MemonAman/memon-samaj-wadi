/**
 * mobile/components/AvailabilityCalendar.tsx
 * Reusable monthly availability calendar component (Phase 4).
 *
 * Color rules (per business requirements):
 *  - Green : AVAILABLE
 *  - Red   : CONFIRMED / unavailable
 *  - Yellow: PENDING approval / temporarily held
 *  - Grey  : PAST or BLOCKED / disabled dates
 */

import React, { useMemo } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import {
  AvailabilityResponse,
  CalendarDayItem,
  DayAvailabilityStatus,
} from "../services/hallService";
import { Colors, Radius, Spacing } from "../constants/theme";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface AvailabilityCalendarProps {
  data: AvailabilityResponse | null;
  loading: boolean;
  selectedDate: string | null;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onRefresh: () => void;
  onSelectDay: (day: CalendarDayItem) => void;
}

function getStatusColors(status: DayAvailabilityStatus) {
  switch (status) {
    case "AVAILABLE":
      return { bg: "#DCFCE7", border: "#4ADE80", text: "#14532D" };
    case "CONFIRMED":
      return { bg: "#FEE2E2", border: "#F87171", text: "#991B1B" };
    case "PENDING":
      return { bg: "#FEF3C7", border: "#FBBF24", text: "#92400E" };
    case "BLOCKED":
    case "PAST":
    default:
      return { bg: "#E5E7EB", border: "#CBD5E1", text: "#64748B" };
  }
}

export function AvailabilityCalendar({
  data,
  loading,
  selectedDate,
  onPrevMonth,
  onNextMonth,
  onRefresh,
  onSelectDay,
}: AvailabilityCalendarProps) {
  const leadingBlanks = useMemo(() => {
    if (!data || data.days.length === 0) return 0;
    const first = new Date(`${data.days[0].date}T00:00:00`);
    return first.getDay();
  }, [data]);

  const gridCells: Array<CalendarDayItem | null> = useMemo(() => {
    if (!data) return [];
    const blanks: Array<CalendarDayItem | null> = Array.from(
      { length: leadingBlanks },
      () => null
    );
    return [...blanks, ...data.days];
  }, [data, leadingBlanks]);

  return (
    <View style={styles.container}>
      {/* Month Navigation Header */}
      <View style={styles.headerRow}>
        <TouchableOpacity
          onPress={onPrevMonth}
          style={styles.navBtn}
          accessibilityLabel="Previous month"
        >
          <Ionicons name="chevron-back" size={20} color={Colors.primaryDark} />
        </TouchableOpacity>

        <View style={styles.titleWrap}>
          <Text style={styles.monthTitle}>{data?.month_name || "Loading..."}</Text>
          <Text style={styles.tzHint}>All dates in IST (Asia/Kolkata)</Text>
        </View>

        <View style={styles.rightControls}>
          <TouchableOpacity
            onPress={onRefresh}
            style={styles.navBtn}
            accessibilityLabel="Refresh availability"
          >
            <Ionicons name="refresh" size={18} color={Colors.primaryDark} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onNextMonth}
            style={styles.navBtn}
            accessibilityLabel="Next month"
          >
            <Ionicons name="chevron-forward" size={20} color={Colors.primaryDark} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Color Legend */}
      <View style={styles.legendRow}>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: "#22C55E" }]} />
          <Text style={styles.legendLabel}>
            Available ({data?.summary.available ?? 0})
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: "#F59E0B" }]} />
          <Text style={styles.legendLabel}>
            Pending ({data?.summary.pending ?? 0})
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: "#EF4444" }]} />
          <Text style={styles.legendLabel}>
            Booked ({data?.summary.confirmed ?? 0})
          </Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: "#94A3B8" }]} />
          <Text style={styles.legendLabel}>Past / Disabled</Text>
        </View>
      </View>

      {/* Weekday Headers */}
      <View style={styles.weekdaysRow}>
        {WEEKDAYS.map((wd) => (
          <Text key={wd} style={styles.weekdayText}>
            {wd}
          </Text>
        ))}
      </View>

      {/* Calendar Grid */}
      {loading && !data ? (
        <View style={styles.loaderBox}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loaderText}>Fetching live availability...</Text>
        </View>
      ) : (
        <View style={styles.grid}>
          {gridCells.map((cell, index) => {
            if (!cell) {
              return <View key={`blank-${index}`} style={styles.dayCellWrapper} />;
            }

            const palette = getStatusColors(cell.status);
            const isSelected = cell.date === selectedDate;
            const isToday = cell.date === data?.today;

            return (
              <View key={cell.date} style={styles.dayCellWrapper}>
                <TouchableOpacity
                  activeOpacity={cell.is_selectable ? 0.75 : 1}
                  disabled={!cell.is_selectable}
                  onPress={() => onSelectDay(cell)}
                  style={[
                    styles.dayCell,
                    {
                      backgroundColor: palette.bg,
                      borderColor: isSelected ? Colors.primaryDark : palette.border,
                      borderWidth: isSelected ? 2.5 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.dayNumber,
                      { color: palette.text },
                      isSelected && styles.dayNumberSelected,
                    ]}
                  >
                    {cell.day}
                  </Text>
                  {isToday ? <View style={styles.todayIndicator} /> : null}
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  navBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    backgroundColor: Colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  rightControls: {
    flexDirection: "row",
    gap: 6,
  },
  titleWrap: {
    alignItems: "center",
    flex: 1,
  },
  monthTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: Colors.primaryDark,
  },
  tzHint: {
    fontSize: 11,
    color: Colors.textMuted,
    marginTop: 2,
  },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 14,
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.sm,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendLabel: {
    fontSize: 11.5,
    color: Colors.textSecondary,
    fontWeight: "600",
  },
  weekdaysRow: {
    flexDirection: "row",
    marginBottom: 6,
  },
  weekdayText: {
    width: "14.285%",
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
    color: Colors.textMuted,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
  },
  dayCellWrapper: {
    width: "14.285%",
    padding: 3,
  },
  dayCell: {
    aspectRatio: 1,
    borderRadius: Radius.sm,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  dayNumber: {
    fontSize: 14,
    fontWeight: "700",
  },
  dayNumberSelected: {
    textDecorationLine: "underline",
  },
  todayIndicator: {
    position: "absolute",
    bottom: 4,
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: Colors.primaryDark,
  },
  loaderBox: {
    paddingVertical: 40,
    alignItems: "center",
    gap: 10,
  },
  loaderText: {
    fontSize: 13,
    color: Colors.textMuted,
  },
});
