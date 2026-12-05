/**
 * admin/src/services/api.ts
 * Central Axios instance with JWT Authorization attachment and automatic
 * refresh-token rotation on HTTP 401 responses.
 */

import axios from "axios";
import type { AxiosError, InternalAxiosRequestConfig } from "axios";

function resolveApiBaseUrl(): string {
  const configured =
    import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api";
  if (typeof window !== "undefined") {
    const pageHost = window.location.hostname;
    const isLocalHost = pageHost === "localhost" || pageHost === "127.0.0.1";
    if (!isLocalHost && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(configured)) {
      return configured.replace(
        /^(https?:\/\/)(127\.0\.0\.1|localhost)/i,
        `$1${pageHost}`
      );
    }
  }
  return configured;
}

const API_BASE_URL = resolveApiBaseUrl();

const ACCESS_TOKEN_KEY = "msw_admin_access_token";
const REFRESH_TOKEN_KEY = "msw_admin_refresh_token";
const USER_STORAGE_KEY = "msw_admin_user";

export const tokenStorage = {
  getAccess: () => localStorage.getItem(ACCESS_TOKEN_KEY),
  getRefresh: () => localStorage.getItem(REFRESH_TOKEN_KEY),
  setTokens: (access: string, refresh: string) => {
    localStorage.setItem(ACCESS_TOKEN_KEY, access);
    localStorage.setItem(REFRESH_TOKEN_KEY, refresh);
  },
  getUser: () => {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },
  setUser: (user: unknown) => {
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  },
  clear: () => {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
  },
};

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
  },
});

// Attach Bearer access token to every outgoing request
api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = tokenStorage.getAccess();
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (config.data instanceof FormData && config.headers) {
    delete config.headers["Content-Type"];
  }
  return config;
});

// Refresh queue so concurrent 401s wait for a single refresh request
let isRefreshing = false;
let failedQueue: Array<{
  resolve: (token: string) => void;
  reject: (err: unknown) => void;
}> = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else if (token) {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    if (
      error.response?.status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !originalRequest.url?.includes("/auth/admin-login/") &&
      !originalRequest.url?.includes("/auth/token/refresh/")
    ) {
      const refreshToken = tokenStorage.getRefresh();
      if (!refreshToken) {
        tokenStorage.clear();
        return Promise.reject(error);
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({
            resolve: (newToken: string) => {
              if (originalRequest.headers) {
                originalRequest.headers.Authorization = `Bearer ${newToken}`;
              }
              resolve(api(originalRequest));
            },
            reject,
          });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const res = await axios.post(`${API_BASE_URL}/auth/token/refresh/`, {
          refresh: refreshToken,
        });
        const newAccess: string = res.data.access;
        const newRefresh: string = res.data.refresh || refreshToken;
        tokenStorage.setTokens(newAccess, newRefresh);
        processQueue(null, newAccess);

        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${newAccess}`;
        }
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        tokenStorage.clear();
        window.location.href = "/login";
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export function extractApiError(err: unknown, fallback = "Something went wrong."): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as
      | { error?: { message?: string }; detail?: string; message?: string }
      | undefined;
    if (data?.error?.message) return data.error.message;
    if (data?.detail) return data.detail;
    if (data?.message) return data.message;
    if (!err.response) {
      return "Unable to reach the backend server. Please make sure Django is running.";
    }
  }
  return fallback;
}

export function triggerBlobDownload(
  data: BlobPart,
  mimeType: string,
  filename: string
): void {
  const blob = new Blob([data], { type: mimeType });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

export default api;