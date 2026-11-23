/**
 * mobile/app/(tabs)/index.tsx
 * Home screen (Phase 3 authenticated landing + quick actions to Calendar & Bookings).
 * Full hall gallery, pricing, and live availability summary connect in Phase 4.
 */

import React from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "../../hooks/useAuth";
import { PrimaryButton } from "../../components/PrimaryButton";
import { Colors, Radius, Spacing } from "../../constants/theme";

export default function HomeScreen() {
  const { user } = useAuth();
  const router = useRouter();

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.heroCard}>
        <Text style={styles.greeting}>
          Assalamu Alaikum, {user?.full_name || "Guest"}
        </Text>
        <Text style={styles.heroTitle}>Memon Samaj Wadi</Text>
        <Text style={styles.heroSubtitle}>
          Book the community hall for marriages, receptions, engagements, and
          family functions — 24-hour reservation per calendar date.
        </Text>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>Authenticated • {user?.mobile_number}</Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Quick Actions</Text>
        <PrimaryButton
          title="Check Availability Calendar"
          onPress={() => router.push("/(tabs)/calendar")}
          style={styles.actionBtn}
        />
        <PrimaryButton
          title="View My Bookings"
          variant="outline"
          onPress={() => router.push("/(tabs)/bookings")}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Booking Process</Text>
        <Text style={styles.stepText}>
          1. Select an available green date on the calendar (Phase 4).
        </Text>
        <Text style={styles.stepText}>
          2. Submit your function request — Samaj admin reviews &amp; approves
          (Phase 5).
        </Text>
        <Text style={styles.stepText}>
          3. Complete online or office cash payment (Phase 6).
        </Text>
        <Text style={styles.stepText}>
          4. Download &amp; share your official PDF Pavti on WhatsApp (Phase 7).
        </Text>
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
  badge: {
    marginTop: 14,
    alignSelf: "flex-start",
    backgroundColor: "rgba(198,151,73,0.18)",
    borderWidth: 1,
    borderColor: Colors.gold,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  badgeText: {
    color: Colors.gold,
    fontSize: 12,
    fontWeight: "600",
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: Colors.primaryDark,
    marginBottom: 12,
  },
  actionBtn: {
    marginBottom: 10,
  },
  stepText: {
    fontSize: 13.5,
    color: Colors.textSecondary,
    lineHeight: 21,
    marginBottom: 6,
  },
});

