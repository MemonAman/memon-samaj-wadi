/**
 * mobile/app/(tabs)/profile.tsx
 * Customer profile screen: view/update name, email, address and logout.
 */

import React, { useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { FormField } from "../../components/FormField";
import { PrimaryButton } from "../../components/PrimaryButton";
import { useAuth } from "../../hooks/useAuth";
import { authService } from "../../services/authService";
import { extractMobileApiError } from "../../services/api";
import { Colors, Radius, Spacing } from "../../constants/theme";

export default function ProfileScreen() {
  const { user, setAuthenticatedUser, logout } = useAuth();
  const router = useRouter();

  const [fullName, setFullName] = useState(user?.full_name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [address, setAddress] = useState(user?.address || "");
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || "");
      setEmail(user.email || "");
      setAddress(user.address || "");
    }
  }, [user]);

  const handleSaveProfile = async () => {
    setStatusMsg(null);
    setErrorMsg(null);

    if (fullName.trim().length < 2) {
      setErrorMsg("Full name must be at least 2 characters.");
      return;
    }

    setSaving(true);
    try {
      const updated = await authService.updateProfile({
        full_name: fullName.trim(),
        email: email.trim(),
        address: address.trim(),
      });
      setAuthenticatedUser(updated);
      setStatusMsg("Profile updated successfully.");
    } catch (err) {
      setErrorMsg(extractMobileApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const confirmLogout = () => {
    Alert.alert("Logout", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Logout",
        style: "destructive",
        onPress: async () => {
          setLoggingOut(true);
          try {
            await logout();
            router.replace("/(auth)/login");
          } finally {
            setLoggingOut(false);
          }
        },
      },
    ]);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={styles.flex}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.headerCard}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {(user?.full_name || "U").slice(0, 2).toUpperCase()}
            </Text>
          </View>
          <View style={styles.headerMeta}>
            <Text style={styles.userName}>{user?.full_name}</Text>
            <Text style={styles.userMobile}>{user?.mobile_number}</Text>
            <Text style={styles.userRole}>Role: {user?.role}</Text>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Profile Details</Text>

          {errorMsg ? (
            <View style={styles.errorBanner}>
              <Text style={styles.errorText}>{errorMsg}</Text>
            </View>
          ) : null}

          {statusMsg ? (
            <View style={styles.successBanner}>
              <Text style={styles.successText}>{statusMsg}</Text>
            </View>
          ) : null}

          <FormField
            label="Mobile Number"
            value={user?.mobile_number || ""}
            editable={false}
            hint="Verified mobile number cannot be changed."
          />

          <FormField
            label="Full Name"
            value={fullName}
            onChangeText={setFullName}
            placeholder="Your full name"
          />

          <FormField
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="name@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
          />

          <FormField
            label="Address"
            value={address}
            onChangeText={setAddress}
            placeholder="House / Street / City"
            multiline
            numberOfLines={3}
          />

          <PrimaryButton
            title="Save Profile"
            onPress={handleSaveProfile}
            loading={saving}
          />
        </View>

        <View style={styles.card}>
          <PrimaryButton
            title="Logout"
            variant="danger"
            onPress={confirmLogout}
            loading={loggingOut}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  content: {
    padding: Spacing.md,
    gap: Spacing.md,
  },
  headerCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: Radius.full,
    backgroundColor: Colors.primary,
    borderWidth: 2,
    borderColor: Colors.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: Colors.gold,
    fontSize: 18,
    fontWeight: "800",
  },
  headerMeta: {
    flex: 1,
  },
  userName: {
    fontSize: 18,
    fontWeight: "700",
    color: Colors.text,
  },
  userMobile: {
    marginTop: 2,
    fontSize: 14,
    color: Colors.textSecondary,
  },
  userRole: {
    marginTop: 2,
    fontSize: 12,
    color: Colors.primary,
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
    marginBottom: 14,
  },
  errorBanner: {
    backgroundColor: Colors.dangerBg,
    borderRadius: Radius.sm,
    padding: 10,
    marginBottom: 12,
  },
  errorText: {
    color: Colors.danger,
    fontSize: 13,
    fontWeight: "600",
  },
  successBanner: {
    backgroundColor: Colors.successBg,
    borderRadius: Radius.sm,
    padding: 10,
    marginBottom: 12,
  },
  successText: {
    color: Colors.success,
    fontSize: 13,
    fontWeight: "600",
  },
});

