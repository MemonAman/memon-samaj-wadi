/**
 * mobile/components/BrandHeader.tsx
 * Memon Samaj Wadi branding header used on auth screens.
 */

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Colors, Radius, Spacing } from "../constants/theme";

interface BrandHeaderProps {
  title: string;
  subtitle: string;
}

export function BrandHeader({ title, subtitle }: BrandHeaderProps) {
  return (
    <View style={styles.container}>
      <View style={styles.emblem}>
        <Text style={styles.emblemText}>MSW</Text>
      </View>
      <Text style={styles.brandName}>Memon Samaj Wadi</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    marginBottom: Spacing.lg,
  },
  emblem: {
    width: 68,
    height: 68,
    borderRadius: Radius.lg,
    backgroundColor: Colors.primary,
    borderWidth: 2,
    borderColor: Colors.gold,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: Spacing.sm,
  },
  emblemText: {
    color: Colors.gold,
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: 1,
  },
  brandName: {
    fontSize: 13,
    fontWeight: "700",
    color: Colors.goldDark,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginBottom: 6,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: Colors.primaryDark,
    textAlign: "center",
  },
  subtitle: {
    marginTop: 6,
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: "center",
    lineHeight: 20,
    paddingHorizontal: Spacing.md,
  },
});

