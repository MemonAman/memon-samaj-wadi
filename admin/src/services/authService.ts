/**
 * admin/src/services/authService.ts
 * Admin authentication API calls.
 */

import api, { tokenStorage } from "./api";

export interface AdminUser {
  id: number;
  full_name: string;
  mobile_number: string;
  email: string | null;
  address: string | null;
  role: "ADMIN" | "CUSTOMER";
  is_active: boolean;
  created_at: string;
}

interface LoginResponse {
  success: boolean;
  message: string;
  access: string;
  refresh: string;
  user: AdminUser;
}

export const authService = {
  async login(mobile_number: string, password: string): Promise<AdminUser> {
    const { data } = await api.post<LoginResponse>("/auth/admin-login/", {
      mobile_number,
      password,
    });
    if (data.user.role !== "ADMIN") {
      throw new Error("Only Samaj administrators can access this dashboard.");
    }
    tokenStorage.setTokens(data.access, data.refresh);
    tokenStorage.setUser(data.user);
    return data.user;
  },

  async fetchProfile(): Promise<AdminUser> {
    const { data } = await api.get<{ success: boolean; user: AdminUser }>(
      "/auth/profile/"
    );
    if (data.user.role !== "ADMIN") {
      tokenStorage.clear();
      throw new Error("Admin privileges required.");
    }
    tokenStorage.setUser(data.user);
    return data.user;
  },

  async logout(): Promise<void> {
    const refresh = tokenStorage.getRefresh();
    try {
      if (refresh) {
        await api.post("/auth/logout/", { refresh });
      }
    } finally {
      tokenStorage.clear();
    }
  },
};

