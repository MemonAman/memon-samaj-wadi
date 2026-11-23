/**
 * mobile/app/(auth)/register.tsx
 * Public customer registration screen (anyone can register with full name + mobile).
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

export default function RegisterScreen() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRegister = async () => {
    setError(null);
    if (fullName.trim().length < 2) {
      setError("Please enter your full name (at least 2 characters).");
      return;
    }
    const cleaned = mobile.replace(/\D/g, "");
    if (cleaned.length !== 10) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }

    setLoading(true);
    try {
      const normalized = normalizeIndianMobile(cleaned);
      const res = await authService.register(fullName, normalized, email);
      router.push({
        pathname: "/(auth)/verify-otp",
        params: {
          mobile: normalized,
          purpose: "REGISTER",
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
            title="Create Account"
            subtitle="Anyone can register to check Samaj Wadi dates and submit booking requests."
          />

          <View style={styles.card}>
            {error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{error}</Text>
              </View>
            ) : null}

            <FormField
              label="Full Name *"
              placeholder="e.g. Yusuf Memon"
              autoCapitalize="words"
              value={fullName}
              onChangeText={setFullName}
            />

            <FormField
              label="Mobile Number *"
              prefix="+91"
              placeholder="9876543210"
              keyboardType="phone-pad"
              maxLength={10}
              value={mobile}
              onChangeText={(text) => setMobile(text.replace(/[^\d]/g, ""))}
              hint="Used for OTP login and official Pavti receipts."
            />

            <FormField
              label="Email (Optional)"
              placeholder="name@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />

            <PrimaryButton
              title="Register & Send OTP"
              onPress={handleRegister}
              loading={loading}
            />

            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Already registered? </Text>
              <TouchableOpacity onPress={() => router.replace("/(auth)/login")}>
                <Text style={styles.switchAction}>Sign In</Text>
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

