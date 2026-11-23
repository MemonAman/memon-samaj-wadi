/**
 * mobile/constants/config.ts
 * Resolves backend API base URL cleanly across Expo Go (LAN), Android emulator, and iOS simulator.
 */

import Constants from "expo-constants";
import { Platform } from "react-native";

function resolveApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl.replace(/\/+$/, "");
  }

  // Extract Metro bundler host IP (e.g., "192.168.1.71:8081" -> "192.168.1.71")
  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(":")[0];
    if (host && host !== "localhost" && host !== "127.0.0.1") {
      return `http://${host}:8000/api`;
    }
  }

  // Android emulator maps host loopback to 10.0.2.2
  if (Platform.OS === "android") {
    return "http://10.0.2.2:8000/api";
  }

  return "http://127.0.0.1:8000/api";
}

export const API_BASE_URL = resolveApiBaseUrl();
export const APP_NAME = "Memon Samaj Wadi";

