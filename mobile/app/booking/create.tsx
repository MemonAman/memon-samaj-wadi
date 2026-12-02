/**
 * mobile/app/booking/create.tsx
 * Module 5: Booking Request Form Screen.
 * Re-verifies availability on the backend inside an atomic transaction.
 */

import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "../../hooks/useAuth";
import { FormField } from "../../components/FormField";
import { PrimaryButton } from "../../components/PrimaryButton";
import {
  bookingService,
  FUNCTION_TYPE_OPTIONS,
  FunctionType,
} from "../../services/bookingService";
import { extractMobileApiError } from "../../services/api";
import { Colors, Radius, Spacing } from "../../constants/theme";

export default function CreateBookingScreen() {
  const router = useRouter();
  const { user, refreshProfile } = useAuth();
  const params = useLocalSearchParams<{
    date?: string;
    weekday?: string;
    hallName?: string;
    bookingPrice?: string;
    advanceAmount?: string;
  }>();

  const selectedDate = params.date || "";
  const [fullName, setFullName] = useState(user?.full_name || "");
  const [functionType, setFunctionType] = useState<FunctionType>("MARRIAGE");
  const [functionDetails, setFunctionDetails] = useState("");
  const [address, setAddress] = useState(user?.address || "");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    setError(null);
    if (!selectedDate) {
      setError("No booking date selected. Please choose a date from the calendar.");
      return;
    }
    if (fullName.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }

    setSubmitting(true);
    try {
      const booking = await bookingService.createBooking({
        booking_date: selectedDate,
        function_type: functionType,
        function_description: functionDetails.trim(),
        customer_address: address.trim(),
        full_name: fullName.trim(),
      });
      refreshProfile().catch(() => {});
      router.replace({
        pathname: "/booking/[id]",
        params: { id: String(booking.id), created: "1" },
      });
    } catch (err) {
      setError(extractMobileApiError(err, "Could not submit booking request."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backBtn}
          accessibilityLabel="Back"
        >
          <Ionicons name="arrow-back" size={22} color={Colors.white} />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Request Hall Booking</Text>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          {/* Selected Date Highlight Banner */}
          <View style={styles.dateCard}>
            <Text style={styles.dateLabel}>Selected Booking Date (24 Hours)</Text>
            <Text style={styles.dateValue}>
              {selectedDate || "Not Selected"}{" "}
              {params.weekday ? `(${params.weekday})` : ""}
            </Text>
            <Text style={styles.hallLine}>
              {params.hallName || "Memon Samaj Wadi"}
            </Text>
            {params.bookingPrice ? (
              <Text style={styles.priceLine}>
                Total: ₹{Number(params.bookingPrice).toLocaleString("en-IN")} &bull;
                Advance Required: ₹
                {Number(params.advanceAmount || 0).toLocaleString("en-IN")}
              </Text>
            ) : null}
          </View>

          <View style={styles.noticeBox}>
            <Ionicons
              name="information-circle-outline"
              size={20}
              color={Colors.goldDark}
            />
            <Text style={styles.noticeText}>
              Submitting a request temporarily holds this date, but{" "}
              <Text style={{ fontWeight: "700" }}>
                does not confirm your booking
              </Text>
              . Samaj administrator approval and required payment are mandatory.
            </Text>
          </View>

          <View style={styles.formCard}>
            {error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <FormField
              label="Full Name *"
              value={fullName}
              onChangeText={setFullName}
              placeholder="Enter full name"
              autoCapitalize="words"
            />

            <FormField
              label="Mobile Number *"
              value={user?.mobile_number || ""}
              editable={false}
              hint="Verified mobile number linked to your account."
            />

            <Text style={styles.fieldLabel}>Function Type *</Text>
            <View style={styles.chipWrap}>
              {FUNCTION_TYPE_OPTIONS.map((opt) => {
                const active = opt.value === functionType;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    onPress={() => setFunctionType(opt.value)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <FormField
              label="Function Details (Optional)"
              value={functionDetails}
              onChangeText={setFunctionDetails}
              placeholder="e.g. Nikah at 11 AM, Lunch & Dinner setup"
              multiline
              numberOfLines={3}
            />

            <FormField
              label="Address (Optional)"
              value={address}
              onChangeText={setAddress}
              placeholder="Residential address"
              multiline
              numberOfLines={2}
            />

            <PrimaryButton
              title="Submit Booking Request"
              onPress={handleSubmit}
              loading={submitting}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  flex: {
    flex: 1,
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
  dateCard: {
    backgroundColor: Colors.primaryDark,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderLeftWidth: 4,
    borderLeftColor: Colors.gold,
  },
  dateLabel: {
    color: Colors.gold,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
  },
  dateValue: {
    marginTop: 4,
    color: Colors.white,
    fontSize: 22,
    fontWeight: "800",
  },
  hallLine: {
    marginTop: 4,
    color: "rgba(255,255,255,0.85)",
    fontSize: 14,
    fontWeight: "600",
  },
  priceLine: {
    marginTop: 6,
    color: Colors.gold,
    fontSize: 13,
    fontWeight: "600",
  },
  noticeBox: {
    flexDirection: "row",
    gap: 10,
    backgroundColor: Colors.goldSoft,
    borderRadius: Radius.md,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.gold,
    alignItems: "flex-start",
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    color: Colors.text,
    lineHeight: 19,
  },
  formCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  errorBanner: {
    backgroundColor: Colors.dangerBg,
    borderRadius: Radius.sm,
    padding: 12,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: "#FECACA",
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13,
    fontWeight: "600",
  },
  fieldLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: Colors.text,
    marginBottom: 8,
  },
  chipWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: Spacing.md,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: Radius.full,
    borderWidth: 1,
    borderColor: Colors.borderStrong,
    backgroundColor: Colors.surfaceMuted,
  },
  chipActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  chipText: {
    fontSize: 13,
    fontWeight: "600",
    color: Colors.textSecondary,
  },
  chipTextActive: {
    color: Colors.white,
  },
});
