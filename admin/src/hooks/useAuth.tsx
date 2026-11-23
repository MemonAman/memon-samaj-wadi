/**
 * admin/src/hooks/useAuth.tsx
 * Authentication provider & hook for the Admin Dashboard.
 */

import React, { createContext, useContext, useEffect, useState } from "react";
import { authService } from "../services/authService";
import type { AdminUser } from "../services/authService";
import { tokenStorage } from "../services/api";

interface AuthContextValue {
  user: AdminUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (mobileNumber: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(() => tokenStorage.getUser());
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let mounted = true;

    async function verifySession() {
      const access = tokenStorage.getAccess();
      if (!access) {
        if (mounted) {
          setUser(null);
          setIsLoading(false);
        }
        return;
      }

      try {
        const freshUser = await authService.fetchProfile();
        if (mounted) setUser(freshUser);
      } catch {
        tokenStorage.clear();
        if (mounted) setUser(null);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }

    verifySession();
    return () => {
      mounted = false;
    };
  }, []);

  const login = async (mobileNumber: string, password: string) => {
    const loggedInUser = await authService.login(mobileNumber, password);
    setUser(loggedInUser);
  };

  const logout = async () => {
    await authService.logout();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user && user.role === "ADMIN"),
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}