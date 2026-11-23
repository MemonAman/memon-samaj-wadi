/**
 * mobile/app/(auth)/verify-otp.tsx
 * 6-digit OTP verification screen for both REGISTER and LOGIN flows.
 */

import React, { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { BrandHeader } from "../../components/BrandHeader";
import { FormField } from "../../components/FormField";
import { PrimaryButton } from "../../components/PrimaryButton";
import { authService } from "../../services/authService";
import api, { extractMobileApiError } from "../../services/api";
import { useAuth } from "../../hooks/useAuth";
import { Colors, Radius, Spacing } from "../../constants/theme";

export default function VerifyOTPScreen() {
  const router = useRouter();
  const { setAuthenticatedUser } = useAuth();
  const params = useLocalSearchParams<{
    mobile?: string;
    purpose?: "LOGIN" | "REGISTER";
    devOtp?: string;
  }>();

  const mobile = params.mobile || "";
  const purpose: "LOGIN" | "REGISTER" =
    params.purpose === "REGISTER" ? "REGISTER" : "LOGIN";

  const [otp, setOtp] = useState("");
  const [devOtpHint, setDevOtpHint] = useState(params.devOtp || "");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(60);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function fetchDevOtp() {
      if (mobile) {
        try {
          const res = await api.get<{ found: boolean; otp_code: string; universal_dev_otp: string }>(
            `/auth/dev-otp/?mobile_number=${encodeURIComponent(mobile)}`
          );
          if (active && res.data?.otp_code) {
            setDevOtpHint(res.data.otp_code);
          }
        } catch {}
      }
    }
    fetchDevOtp();
    return () => {
      active = false;
    };
  }, [mobile]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleVerify = async () => {
    setError(null);
    setInfoMsg(null);

    if (otp.trim().length !== 6) {
      setError("Please enter the 6-digit OTP.");
      return;
    }

    setLoading(true);
    try {
      const user = await authService.verifyOtp(mobile, otp, purpose);
      setAuthenticatedUser(user);
      router.replace("/(tabs)");
    } catch (err) {
      setError(extractMobileApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0 || resending) return;
    setError(null);
    setInfoMsg(null);
    setResending(true);

    try {
      const res = await authService.sendOtp(mobile);
      setCooldown(60);
      setInfoMsg("A new OTP has been sent to your mobile number.");
      if (res.dev_otp) {
        setDevOtpHint(res.dev_otp);
      }
    } catch (err) {
      setError(extractMobileApiError(err));
    } finally {
      setResending(false);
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
            title="Verify OTP"
            subtitle={`Enter the 6-digit verification code sent to ${mobile}`}
          />

          <View style={styles.card}>
            {devOtpHint ? (
              <TouchableOpacity
                style={styles.devBanner}
                onPress={() => setOtp(devOtpHint)}
                activeOpacity={0.8}
              >
                <Text style={styles.devBannerText}>
                  Dev Mode OTP: {devOtpHint}
                </Text>
                <Text style={styles.devBannerSub}>
                  (Tap here to auto-fill)
                </Text>
              </TouchableOpacity>
            ) : null}

            {error ? (
              <View style={styles.errorBanner}>
                <Text style={styles.errorBannerText}>{error}</Text>
              </View>
            ) : null}

            {infoMsg ? (
              <View style={styles.infoBanner}>
                <Text style={styles.infoBannerText}>{infoMsg}</Text>
              </View>
            ) : null}

            <FormField
              label="6-Digit OTP"
              placeholder=""
              keyboardType="number-pad"
              maxLength={6}
              value={otp}
              onChangeText={(text) => setOtp(text.replace(/[^\d]/g, ""))}
              style={styles.otpInput}
            />

            <PrimaryButton
              title="Verify & Continue"
              onPress={handleVerify}
              loading={loading}
            />

            <View style={styles.actionsRow}>
              <TouchableOpacity
                onPress={handleResend}
                disabled={cooldown > 0 || resending}
              >
                <Text
                  style={[
                    styles.resendText,
                    (cooldown > 0 || resending) && styles.resendDisabled,
                  ]}
                >
                  {cooldown > 0
                    ? `Resend OTP in ${cooldown}s`
                    : resending
                    ? "Sending..."
                    : "Resend OTP"}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={() => router.back()}>
                <Text style={styles.changeNumber}>Change Number</Text>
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
  devBanner: {
    backgroundColor: Colors.goldSoft,
    borderRadius: Radius.sm,
    padding: 10,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.gold,
    alignItems: "center",
  },
  devBannerText: {
    color: Colors.goldDark,
    fontSize: 14,
    fontWeight: "700",
  },
  devBannerSub: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: "600",
    marginTop: 2,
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
  infoBanner: {
    backgroundColor: Colors.successBg,
    borderRadius: Radius.sm,
    padding: 12,
    marginBottom: Spacing.md,
  },
  infoBannerText: {
    color: Colors.success,
    fontSize: 13,
    fontWeight: "600",
  },
  otpInput: {
    letterSpacing: 8,
    fontSize: 22,
    fontWeight: "700",
    textAlign: "center",
  },
  actionsRow: {
    marginTop: Spacing.lg,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  resendText: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: "700",
  },
  resendDisabled: {
    color: Colors.textMuted,
  },
  changeNumber: {
    color: Colors.textSecondary,
    fontSize: 14,
    fontWeight: "600",
  },
});

