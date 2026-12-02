/**
 * mobile/services/pushNotifications.ts
 * Expo Push Notifications registration, foreground display handler, and token cleanup.
 * Guards safely against emulators and Expo Go on Android (SDK 53+ remote push restriction).
 */

import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { bookingService } from "./bookingService";

const PUSH_TOKEN_KEY = "msw_mobile_expo_push_token";

let handlerConfigured = false;

export function configureForegroundNotifications(): void {
  if (handlerConfigured || Platform.OS === "web") return;
  handlerConfigured = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: true,
      }),
    });
  } catch {
    // Ignore on unsupported runtime environments
  }
}

export async function registerForPushNotifications(): Promise<string | null> {
  if (Platform.OS === "web") return null;

  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Booking & Payment Updates",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#0F4C3A",
      });
    }

    if (!Device.isDevice) {
      return null;
    }

    // Remote push tokens in Expo Go Android are restricted in newer SDKs;
    // skip gracefully in Expo Go while keeping full support in Dev/EAS builds.
    if (Constants.appOwnership === "expo" && Platform.OS === "android") {
      return null;
    }

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== "granted") {
      return null;
    }

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;

    const tokenResp = projectId
      ? await Notifications.getExpoPushTokenAsync({ projectId })
      : await Notifications.getExpoPushTokenAsync();

    const expoToken = tokenResp.data;
    if (!expoToken) return null;

    await bookingService.registerPushToken(expoToken, Platform.OS);
    await SecureStore.setItemAsync(PUSH_TOKEN_KEY, expoToken);
    return expoToken;
  } catch {
    // Non-fatal: in-app notification inbox remains fully operational
    return null;
  }
}

export async function unregisterPushNotifications(): Promise<void> {
  try {
    const token = await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
    await bookingService.unregisterPushToken(token || undefined);
    await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
  } catch {
    // Never block user logout on push cleanup
  }
}
