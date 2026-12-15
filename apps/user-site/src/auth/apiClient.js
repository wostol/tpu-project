// src/auth/apiClient.js
// УЛУЧШЕНИЯ (задача 1):
//  - Один параллельный refresh-promise + очередь ожидающих запросов
//    (раньше несколько 401 одновременно запускали несколько refresh-запросов).
//  - Кулдаун 3с против шторма refresh-запросов.
//  - При провале refresh — событие "auth-logout" (store слушает и переходит
//    в unauthenticated). Не вызываем store напрямую — нет циклической зависимости.
//  - /auth/refresh, /auth/test-login, /auth/logout не пытаются рефрешить сами себя.
// Фаза 5 (F-014): console.* → logger (в проде молчит).
// Фаза 6 (F-022): таймаут на все запросы через AbortController (15с),
// включая auth-чек и refresh — зависший бэкенд больше не подвешивает UI.
import authService from "../authService";
import { API_BASE_URL as BASE_URL } from "../config";
import { log, warn } from "../lib/logger";

let isRefreshing = false;
let refreshPromise = null;
let requestQueue = [];
let lastRefreshTime = 0;
const REFRESH_COOLDOWN_MS = 3000;

// F-022: если бэкенд завис — fetch висит бесконечно. AbortController
// обрывает запрос по таймауту.
const DEFAULT_TIMEOUT_MS = 15000;

const SKIP_REFRESH = ["/auth/refresh", "/auth/test-login", "/auth/logout"];
const shouldSkipRefresh = (endpoint) =>
  SKIP_REFRESH.some((p) => endpoint.includes(p));

/** fetch с таймаутом: обрывает соединение по AbortController. */
async function fetchWithTimeout(
  url,
  config = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...config, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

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
  const res = await fetchWithTimeout(`${BASE_URL}/auth/refresh`, {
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
    log("[apiClient] Checking auth status...");
    const response = await fetchWithTimeout(`${BASE_URL}/users`, {
      method: "GET",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
    });

    if (response.ok) {
      log("[apiClient] Auth check passed, token is valid");
      return true;
    }

    if (response.status === 401) {
      log("[apiClient] Token expired (401), attempting refresh...");
      const ok = await refreshSession();
      if (!ok) {
        fireAuthLost();
        throw new Error("Refresh failed");
      }
      // ретрай /users после успешного refresh
      const retry = await fetchWithTimeout(`${BASE_URL}/users`, {
        method: "GET",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      return retry.ok;
    }

    throw new Error(`Auth check failed: ${response.status}`);
  } catch (err) {
    warn("[apiClient] Auth check failed:", err?.message);
    if (err?.name === "AbortError") {
      // Таймаут auth-чека не выкидывает пользователя: сеть могла просто
      // лагнуть, кука на месте. Сообщаем об ошибке выше.
      throw new Error("Auth check timeout");
    }
    if (
      err?.message !== "Refresh failed" &&
      err?.message !== "Session expired"
    ) {
      fireAuthLost();
    }
    throw err;
  }
}

const isAbort = (e) => e?.name === "AbortError";

export async function apiRequest(endpoint, options = {}) {
  const url = endpoint.startsWith("http") ? endpoint : `${BASE_URL}${endpoint}`;
  const config = {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...options.headers },
    ...options,
  };

  let response;
  try {
    response = await fetchWithTimeout(url, config);
  } catch (e) {
    // F-022: превращаем AbortError в понятное сообщение.
    if (isAbort(e)) {
      throw new Error("Превышено время ожидания запроса (15 c)");
    }
    throw e;
  }

  if (
    response.status === 401 &&
    !shouldSkipRefresh(endpoint) &&
    !config._retry
  ) {
    config._retry = true;

    // другой запрос уже рефрешит — ждём в очереди
    if (isRefreshing && refreshPromise) {
      await new Promise((resolve, reject) => {
        requestQueue.push({ resolve, reject });
      });
      response = await fetchWithTimeout(url, config).catch((e) => {
        if (isAbort(e))
          throw new Error("Превышено время ожидания запроса (15 c)");
        throw e;
      });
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

    response = await fetchWithTimeout(url, config).catch((e) => {
      if (isAbort(e))
        throw new Error("Превышено время ожидания запроса (15 c)");
      throw e;
    });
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

/*
 * apiList — единый контракт списков: { items, total, page, limit, totalPages }.
 *
 * Slop-аудит («фолбэк вместо контракта»): компоненты угадывали форму ответа
 * цепочками `data?.data ?? data?.items ?? []`. Реальный бэкенд отдаёт ровно
 * две формы: постраничную ({items,total,page,limit,totalPages} — /profile/points)
 * и голый массив (events, orders, teams, notifications, news, shop). Обе
 * нормализуются здесь, один раз; компоненты получают один контракт.
 */
export async function apiList(endpoint, options = {}) {
  const data = await apiRequest(endpoint, options);
  if (Array.isArray(data)) {
    return {
      items: data,
      total: data.length,
      page: 1,
      limit: data.length,
      totalPages: 1,
    };
  }
  if (data && typeof data === "object" && Array.isArray(data.items)) {
    return {
      items: data.items,
      total: Number(data.total ?? data.items.length),
      page: Number(data.page ?? 1),
      limit: Number(data.limit ?? data.items.length),
      totalPages: Number(data.totalPages ?? 1),
    };
  }
  return { items: [], total: 0, page: 1, limit: 0, totalPages: 1 };
}

/*
 * apiDownload — скачивание файла (отчёты: CSV/XLSX) с куками сессии.
 * fetch + blob + имя из Content-Disposition; 403/4xx пробрасываются как
 * Error с серверным сообщением (кнопка «Скачать справку» показывает его).
 */
export async function apiDownload(endpoint, { fallbackName = "report" } = {}) {
  const url = endpoint.startsWith("http") ? endpoint : `${BASE_URL}${endpoint}`;
  const response = await fetchWithTimeout(url, { credentials: "include" });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    const serverMessage = Array.isArray(errData.message)
      ? errData.message.join("; ")
      : errData.message;
    throw new Error(serverMessage || `HTTP ${response.status}`);
  }

  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") || "";
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const name = match?.[1] || fallbackName;

  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
  return name;
}
