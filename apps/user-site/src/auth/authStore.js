// src/auth/authStore.js
// УЛУЧШЕНИЯ (задача 1): синхронизация zustand и access-токена.
//
// Решение: checkAuth() ВСЕГДА бьёт в /api/users (protected). Пока не ответит —
// loading=true (UI показывает скелетон, а не «вышли»). /users отдаёт профиль —
// он и есть источник правды (не localStorage). loading всегда стартует true
// и подтверждается запросом.
//
// Фаза 5 (F-009, 152-ФЗ): partialize БЕЗ user — в localStorage не остаётся
// ФИО/email/группы. В persist теперь только isAuthenticated. После
// перезагрузки user=null до первого checkAuth — скелетон скрывает флэш.
// Миграция v1→v2 вычищает user из старых снапшотов.
//
// B-012: user.id — UUID-строка, сравнения только строгие (===) со строками
// из API. AuthUser: { id: string (UUID), email: string, role: 'USER'|'ADMIN'|'PF' }
import { create } from "zustand";
import { persist } from "zustand/middleware";
import authService from "../authService.js";
import { apiRequest, checkAuthAndRefresh } from "./apiClient.js";
import { log, warn } from "../lib/logger";

const useAuthStore = create(
  persist(
    (set, get) => ({
      isAuthenticated: false,
      user: null,
      loading: true,
      error: null,

      login: () => {
        try {
          set({ error: null, loading: true });
          authService.login();
        } catch (error) {
          set({ error: "Ошибка при входе", loading: false });
          warn("Login error:", error);
        }
      },

      logout: () => {
        try {
          authService.logout();
          set({
            isAuthenticated: false,
            user: null,
            error: null,
            loading: false,
          });
        } catch (error) {
          warn("Logout error:", error);
        }
      },

      handleAuthCallback: async (searchParams) => {
        set({ loading: true, error: null });
        try {
          const success = await authService.handleCallback(searchParams);
          if (success) {
            // F-009: профиль только из API, не из token-ответа.
            const profile = await apiRequest("/users");
            set({
              isAuthenticated: true,
              user: profile,
              loading: false,
              error: null,
            });
            return true;
          }
          set({
            isAuthenticated: false,
            user: null,
            loading: false,
            error: "Не удалось завершить авторизацию",
          });
          return false;
        } catch (error) {
          set({
            isAuthenticated: false,
            user: null,
            loading: false,
            error: error.message || "Ошибка при авторизации",
          });
          return false;
        }
      },

      // 🔥 Proactive проверка при загрузке страницы.
      // B-004: явный set({ loading: true }) в начале — защищает от race, когда
      // checkAuth вызывается повторно (persisted isAuthenticated мог уже
      // выставить loading:false) — иначе ProtectedRoute успевает пропустить
      // пользователя до подтверждения сессии.
      checkAuth: async () => {
        set({ loading: true, error: null });
        try {
          const isValid = await checkAuthAndRefresh();
          if (isValid) {
            const profile = await apiRequest("/users");
            set({
              isAuthenticated: true,
              user: profile,
              loading: false,
              error: null,
            });
            return;
          }
        } catch (err) {
          log("[authStore] Auth check failed:", err?.message);
        }
        set({
          isAuthenticated: false,
          user: null,
          loading: false,
          error: null,
        });
      },

      // Багфикс фазы 4 (CartPage вызывал несуществующий refreshUser):
      // лёгкое обновление профиля из API без переключения loading —
      // Header и баланс обновляются сразу после покупки.
      refreshUser: async () => {
        try {
          const profile = await apiRequest("/users");
          set({ user: profile, isAuthenticated: true });
          return profile;
        } catch (err) {
          warn("[authStore] refreshUser failed:", err?.message);
          return null;
        }
      },

      clearError: () => set({ error: null }),

      updateUser: (userData) => {
        const currentUser = get().user;
        const updatedUser = { ...currentUser, ...userData };
        set({ user: updatedUser });
      },

      forceLogout: () => {
        set({
          isAuthenticated: false,
          user: null,
          error: null,
          loading: false,
        });
      },
    }),
    {
      name: "auth-storage",
      version: 2,
      // F-009: только флаг аутентификации — без ПДн (152-ФЗ).
      partialize: (state) => ({
        isAuthenticated: state.isAuthenticated,
      }),
      // Миграция старых снапшотов: вырезаем user из v1.
      migrate: (persistedState, version) => {
        if (
          version < 2 &&
          persistedState &&
          typeof persistedState === "object"
        ) {
          delete persistedState.user;
        }
        return persistedState;
      },
    },
  ),
);

if (typeof window !== "undefined") {
  window.addEventListener("auth-logout", () => {
    log("[AuthStore] Received auth-logout event");
    const store = useAuthStore.getState();
    store.forceLogout();
    localStorage.removeItem("auth-storage");
    window.location.reload();
  });
}

export const useIsAuthenticated = () =>
  useAuthStore((state) => state.isAuthenticated);
export const useUser = () => useAuthStore((state) => state.user);
export const useAuthLoading = () => useAuthStore((state) => state.loading);
export const useAuthError = () => useAuthStore((state) => state.error);

export default useAuthStore;
