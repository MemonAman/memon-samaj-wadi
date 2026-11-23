/**
 * mobile/app/(auth)/_layout.tsx
 * Stack navigation for Login, Register, and OTP Verification screens.
 */

import React from "react";
import { Stack } from "expo-router";
import { Colors } from "../../constants/theme";

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: Colors.background },
      }}
    />
  );
}

