/**
 * mobile/hooks/useAuth.tsx
 * React Context managing authenticated customer state across Expo Router screens.
 */

import React, { createContext, useContext, useEffect, useState } from "react";
import { CustomerUser, authService } from "../services/authService";
import { secureStorage, setUnauthorizedHandler } from "../services/api";
import {
  registerForPushNotifications,
  unregisterPushNotifications,
} from "../services/pushNotifications";

interface AuthContextValue {
  user: CustomerUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  setAuthenticatedUser: (user: CustomerUser) => void;
  refreshProfile: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<CustomerUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
    });

    let mounted = true;
    async function restoreSession() {
      try {
        const token = await secureStorage.getAccessToken();
        if (!token) {
          if (mounted) setUser(null);
          return;
        }
        const cached = await secureStorage.getUser<CustomerUser>();
        if (mounted && cached) setUser(cached);

        const fresh = await authService.getProfile();
        if (mounted) setUser(fresh);
      } catch {
        await secureStorage.clear();
        if (mounted) setUser(null);
      } finally {
        if (mounted) setIsLoading(false);
      }
    }

    restoreSession();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (user) {
      registerForPushNotifications().catch(() => {});
    }
  }, [user?.id]);

  const setAuthenticatedUser = (loggedInUser: CustomerUser) => {
    setUser(loggedInUser);
  };

  const refreshProfile = async () => {
    const fresh = await authService.getProfile();
    setUser(fresh);
  };

  const logout = async () => {
    await unregisterPushNotifications();
    await authService.logout();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        isAuthenticated: Boolean(user),
        setAuthenticatedUser,
        refreshProfile,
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

