/**
 * mobile/app/(tabs)/bookings.tsx
 * Customer bookings list placeholder — connects to Phase 5 booking APIs.
 */

import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Colors, Radius, Spacing } from "../../constants/theme";

export default function BookingsTabScreen() {
  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <View style={styles.tag}>
          <Text style={styles.tagText}>Phase 5</Text>
        </View>
        <Text style={styles.title}>My Bookings</Text>
        <Text style={styles.body}>
          Your submitted hall booking requests, approval status, payment status,
          and downloadable PDF Pavtis will appear here once Phase 5–7 are built.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    padding: Spacing.md,
    justifyContent: "center",
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tag: {
    alignSelf: "flex-start",
    backgroundColor: Colors.goldSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
    marginBottom: 10,
  },
  tagText: {
    color: Colors.goldDark,
    fontSize: 12,
    fontWeight: "700",
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: Colors.text,
  },
  body: {
    marginTop: 8,
    fontSize: 14,
    color: Colors.textSecondary,
    lineHeight: 20,
  },
});

