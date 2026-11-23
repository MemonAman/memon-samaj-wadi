/**
 * mobile/services/authService.ts
 * Customer OTP authentication & profile API calls.
 */

import api, { secureStorage } from "./api";

export interface CustomerUser {
  id: number;
  full_name: string;
  mobile_number: string;
  email: string | null;
  address: string | null;
  role: "CUSTOMER" | "ADMIN";
  is_active: boolean;
  created_at: string;
}

export interface OTPResponse {
  success: boolean;
  message: string;
  mobile_number: string;
  expires_in_minutes?: number;
  dev_otp?: string;
}

export interface AuthResponse {
  success: boolean;
  message: string;
  access: string;
  refresh: string;
  user: CustomerUser;
}

export function normalizeIndianMobile(input: string): string {
  const digits = input.replace(/[^\d+]/g, "");
  if (digits.startsWith("+91")) return digits;
  if (digits.startsWith("91") && digits.length === 12) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  return digits;
}

export const authService = {
  async register(
    fullName: string,
    mobileNumber: string,
    email?: string
  ): Promise<OTPResponse> {
    const payload: Record<string, string> = {
      full_name: fullName.trim(),
      mobile_number: normalizeIndianMobile(mobileNumber),
    };
    if (email && email.trim()) {
      payload.email = email.trim();
    }
    const { data } = await api.post<OTPResponse>("/auth/register/", payload);
    return data;
  },

  async sendOtp(mobileNumber: string): Promise<OTPResponse> {
    const { data } = await api.post<OTPResponse>("/auth/send-otp/", {
      mobile_number: normalizeIndianMobile(mobileNumber),
    });
    return data;
  },

  async verifyOtp(
    mobileNumber: string,
    otpCode: string,
    purpose: "LOGIN" | "REGISTER"
  ): Promise<CustomerUser> {
    const { data } = await api.post<AuthResponse>("/auth/verify-otp/", {
      mobile_number: normalizeIndianMobile(mobileNumber),
      otp_code: otpCode.trim(),
      purpose,
    });
    await secureStorage.setTokens(data.access, data.refresh);
    await secureStorage.setUser(data.user);
    return data.user;
  },

  async getProfile(): Promise<CustomerUser> {
    const { data } = await api.get<{ success: boolean; user: CustomerUser }>(
      "/auth/profile/"
    );
    await secureStorage.setUser(data.user);
    return data.user;
  },

  async updateProfile(updates: {
    full_name?: string;
    email?: string;
    address?: string;
  }): Promise<CustomerUser> {
    const { data } = await api.put<{ success: boolean; user: CustomerUser }>(
      "/auth/profile/",
      updates
    );
    await secureStorage.setUser(data.user);
    return data.user;
  },

  async logout(): Promise<void> {
    const refresh = await secureStorage.getRefreshToken();
    try {
      if (refresh) {
        await api.post("/auth/logout/", { refresh });
      }
    } finally {
      await secureStorage.clear();
    }
  },
};

