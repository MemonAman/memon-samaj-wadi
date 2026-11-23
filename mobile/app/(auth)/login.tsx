/**
 * mobile/app/(auth)/login.tsx
 * Customer mobile OTP login screen.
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
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { BrandHeader } from "../../components/BrandHeader";
import { FormField } from "../../components/FormField";
import { PrimaryButton } from "../../components/PrimaryButton";
import { authService, normalizeIndianMobile } from "../../services/authService";
import { extractMobileApiError } from "../../services/api";
import { Colors, Radius, Spacing } from "../../constants/theme";

export default function LoginScreen() {
  const router = useRouter();
  const [mobile, setMobile] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSendOtp = async () => {
    setError(null);
    const cleaned = mobile.replace(/\D/g, "");
    if (cleaned.length !== 10) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }

    setLoading(true);
    try {
      const normalized = normalizeIndianMobile(cleaned);
      const res = await authService.sendOtp(normalized);
      router.push({
        pathname: "/(auth)/verify-otp",
        params: {
          mobile: normalized,
          purpose: "LOGIN",
          devOtp: res.dev_otp || "",
        },
      });
    } catch (err) {
      setError(extractMobileApiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
        >
          <BrandHeader
            title="Welcome Back"
            subtitle="Sign in with your registered mobile number to view availability or manage your bookings."
          />

          <View style={styles.card}>
            {error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{error}</Text>
              </View>
            ) : null}

            <FormField
              label="Mobile Number"
              prefix="+91"
              placeholder="9876543210"
              keyboardType="phone-pad"
              maxLength={10}
              value={mobile}
              onChangeText={(text) => setMobile(text.replace(/[^\d]/g, ""))}
              hint="We will send a 6-digit OTP to verify your number."
            />

            <PrimaryButton
              title="Send OTP"
              onPress={handleSendOtp}
              loading={loading}
            />

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>New to Memon Samaj Wadi? </Text>
              <TouchableOpacity
                onPress={() => router.push("/(auth)/register")}
              >
                <Text style={styles.switchAction}>Create Account</Text>
              </TouchableOpacity>
            </View>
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
  scroll: {
    flexGrow: 1,
    justifyContent: "center",
    padding: Spacing.lg,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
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
  errorBannerText: {
    color: Colors.danger,
    fontSize: 13,
    fontWeight: "600",
  },
  switchRow: {
    marginTop: Spacing.lg,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  switchLabel: {
    color: Colors.textSecondary,
    fontSize: 14,
  },
  switchAction: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: "700",
  },
});

