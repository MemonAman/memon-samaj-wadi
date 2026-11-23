/**
 * mobile/app/index.tsx
 * Module 1: Splash Screen with Memon Samaj Wadi branding, loading animation,
 * and automatic JWT authentication check.
 */

import React, { useEffect } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "../hooks/useAuth";
import { Colors, Radius } from "../constants/theme";

export default function SplashScreen() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;

    const timer = setTimeout(() => {
      if (isAuthenticated) {
        router.replace("/(tabs)");
      } else {
        router.replace("/(auth)/login");
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [isLoading, isAuthenticated, router]);

  return (
    <View style={styles.container}>
      <View style={styles.logoBox}>
        <Text style={styles.logoText}>MSW</Text>
      </View>
      <Text style={styles.appName}>Memon Samaj Wadi</Text>
      <Text style={styles.tagline}>Digital Hall Booking &amp; Pavti System</Text>

      <View style={styles.loaderWrap}>
        <ActivityIndicator size="large" color={Colors.gold} />
        <Text style={styles.statusText}>Checking session...</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.primaryDark,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  logoBox: {
    width: 92,
    height: 92,
    borderRadius: Radius.lg,
    backgroundColor: Colors.primary,
    borderWidth: 2.5,
    borderColor: Colors.gold,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  logoText: {
    color: Colors.gold,
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: 1.5,
  },
  appName: {
    color: Colors.white,
    fontSize: 26,
    fontWeight: "800",
    textAlign: "center",
  },
  tagline: {
    marginTop: 6,
    color: Colors.gold,
    fontSize: 14,
    fontWeight: "500",
    textAlign: "center",
  },
  loaderWrap: {
    marginTop: 48,
    alignItems: "center",
    gap: 12,
  },
  statusText: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 13,
  },
});

