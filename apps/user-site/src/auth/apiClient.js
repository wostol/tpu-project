// src/auth/apiClient.js
// УЛУЧШЕНИЯ (задача 1):
//  - Один параллельный refresh-promise + очередь ожидающих запросов
//    (раньше несколько 401 одновременно запускали несколько refresh-запросов).
//  - Кулдаун 3с против шторма refresh-запросов.
//  - При провале refresh — событие "auth-logout" (store слушает и переходит
//    в unauthenticated). Не вызываем store напрямую — нет циклической зависимости.
//  - /auth/refresh, /auth/test-login, /auth/logout не пытаются рефрешить сами себя.
import authService from "../authService";
import { API_BASE_URL as BASE_URL } from "../config";

let isRefreshing = false;
let refreshPromise = null;
let requestQueue = [];
let lastRefreshTime = 0;
const REFRESH_COOLDOWN_MS = 3000;

const SKIP_REFRESH = ["/auth/refresh", "/auth/test-login", "/auth/logout"];
const shouldSkipRefresh = (endpoint) =>
  SKIP_REFRESH.some((p) => endpoint.includes(p));

const flushQueue = (success) => {
  const q = requestQueue.splice(0);
  refreshPromise = null;
  q.forEach(({ resolve, reject }) =>
    success ? resolve() : reject(new Error("Session expired")),
  );
};

const fireAuthLost = () => {
  refreshPromise = null;
  const q = requestQueue.splice(0);
  q.forEach(({ reject }) => reject(new Error("Session expired")));
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("auth-logout"));
  }
};

const doRefresh = async () => {
  const res = await fetch(`${BASE_URL}/auth/refresh`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
  });
  return res.ok;
};

/** Single-shot refresh — используется authStore.checkAuth(). */
export async function refreshSession() {
  if (isRefreshing && refreshPromise) return refreshPromise;
  const now = Date.now();
  if (now - lastRefreshTime < REFRESH_COOLDOWN_MS) return false;
  lastRefreshTime = now;
  isRefreshing = true;
  refreshPromise = (async () => {
    try {
      const ok = await doRefresh();
      if (ok) {
        flushQueue(true);
        return true;
      }
      fireAuthLost();
      return false;
    } catch {
      fireAuthLost();
      return false;
    } finally {
      isRefreshing = false;
    }
  })();
  return refreshPromise;
}

/**
 * Auth-чек: бьём в /users (protected). 200 — сессия валидна; 401 — пробуем
 * refresh один раз и ретрай /users. Возвращает true/false.
 * ВАЖНО: не возвращает профиль — профиль запрашивают отдельно через apiRequest.
 */
export async function checkAuthAndRefresh() {
  try {
    console.log("[apiClient] Checking auth status...");
    const response = await fetch(`${BASE_URL}/users`, {
      method: "GET",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });

    if (response.ok) {
      console.log("[apiClient] Auth check passed, token is valid");
      return true;
    }

    if (response.status === 401) {
      console.log("[apiClient] Token expired (401), attempting refresh...");
      const ok = await refreshSession();
      if (!ok) {
        fireAuthLost();
        throw new Error("Refresh failed");
      }
      // ретрай /users после успешного refresh
      const retry = await fetch(`${BASE_URL}/users`, {
        method: "GET",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      return retry.ok;
    }

    throw new Error(`Auth check failed: ${response.status}`);
  } catch (error) {
    console.error("[apiClient] Auth check failed:", error);
    if (
      error.message !== "Refresh failed" &&
      error.message !== "Session expired"
    ) {
      fireAuthLost();
    }
    throw error;
  }
}

export async function apiRequest(endpoint, options = {}) {
  const url = endpoint.startsWith("http") ? endpoint : `${BASE_URL}${endpoint}`;
  const config = {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options,
  };

  let response = await fetch(url, config);

  if (response.status === 401 && !shouldSkipRefresh(endpoint) && !config._retry) {
    config._retry = true;

    // другой запрос уже рефрешит — ждём в очереди
    if (isRefreshing && refreshPromise) {
      await new Promise((resolve, reject) => {
        requestQueue.push({ resolve, reject });
      });
      response = await fetch(url, config);
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        const serverMessage = Array.isArray(errData.message)
          ? errData.message.join("; ")
          : errData.message;
        throw new Error(serverMessage || `HTTP ${response.status}`);
      }
      return response.json();
    }

    const ok = await refreshSession();
    if (!ok) throw new Error("Session expired");

    response = await fetch(url, config);
  }

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    const serverMessage = Array.isArray(errData.message)
      ? errData.message.join("; ")
      : errData.message;
    throw new Error(serverMessage || `HTTP ${response.status}`);
  }

  return response.json();
}
