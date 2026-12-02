/**
 * mobile/app/_layout.tsx
 * Root Expo Router Stack layout wrapping AuthProvider and SafeAreaProvider.
 */

import React, { useEffect } from "react";
import { Stack, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as Notifications from "expo-notifications";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "../hooks/useAuth";
import { configureForegroundNotifications } from "../services/pushNotifications";
import { Colors } from "../constants/theme";

configureForegroundNotifications();

function NotificationNavigationBridge() {
  const router = useRouter();

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data as
          | { booking_id?: number | string | null }
          | undefined;
        if (data?.booking_id) {
          router.push({
            pathname: "/booking/[id]",
            params: { id: String(data.booking_id) },
          });
        } else {
          router.push("/notifications");
        }
      }
    );

    return () => {
      subscription.remove();
    };
  }, [router]);

  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NotificationNavigationBridge />
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: Colors.background },
          }}
        />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
