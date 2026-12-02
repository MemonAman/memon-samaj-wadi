/**
 * mobile/components/StatusBadge.tsx
 * Reusable badge for Booking Status & Payment Status.
 */

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Radius } from "../constants/theme";

interface StatusBadgeProps {
  label: string;
  type: string;
}

function getPalette(type: string) {
  switch (type) {
    case "CONFIRMED":
    case "PAID":
      return { bg: "#DCFCE7", text: "#166534" };
    case "APPROVED":
      return { bg: "#DBEAFE", text: "#1E40AF" };
    case "PENDING":
    case "PARTIALLY_PAID":
      return { bg: "#FEF3C7", text: "#92400E" };
    case "REJECTED":
    case "UNPAID":
    case "FAILED":
      return { bg: "#FEE2E2", text: "#991B1B" };
    case "CANCELLED":
    case "EXPIRED":
    default:
      return { bg: "#E2E8F0", text: "#475569" };
  }
}

export function StatusBadge({ label, type }: StatusBadgeProps) {
  const palette = getPalette(type);
  return (
    <View style={[styles.badge, { backgroundColor: palette.bg }]}>
      <Text style={[styles.text, { color: palette.text }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    alignSelf: "flex-start",
  },
  text: {
    fontSize: 11.5,
    fontWeight: "700",
    textTransform: "uppercase",
  },
});
