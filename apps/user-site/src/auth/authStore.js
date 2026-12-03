// src/auth/authStore.js
// УЛУЧШЕНИЯ (задача 1): синхронизация zustand и access-токена.
//
// Решение: checkAuth() ВСЕГДА бьёт в /api/users (protected). Пока не ответит —
// loading=true (UI показывает скелетон, а не «вышли»). /users отдаёт профиль —
// он и есть источник правды (не localStorage). При 401 apiClient сам делает
// refresh + ретрай. persist кэширует user только для мгновенной отрисовки;
// loading всегда стартует true и подтверждается запросом.
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import authService from '../authService.js';
import { apiRequest, checkAuthAndRefresh } from './apiClient.js';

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
          set({ error: 'Ошибка при входе', loading: false });
          console.error('Login error:', error);
        }
      },

      logout: () => {
        console.log('[AuthStore] Performing logout...');
        try {
          authService.logout();
          set({
            isAuthenticated: false,
            user: null,
            error: null,
            loading: false,
          });
        } catch (error) {
          console.error('Logout error:', error);
        }
      },

      handleAuthCallback: async (searchParams) => {
        set({ loading: true, error: null });
        try {
          const success = await authService.handleCallback(searchParams);
          if (success) {
            const profile = await apiRequest('/users');
            authService.setUser(profile);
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
            error: 'Не удалось завершить авторизацию',
          });
          return false;
        } catch (error) {
          set({
            isAuthenticated: false,
            user: null,
            loading: false,
            error: error.message || 'Ошибка при авторизации',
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
            const profile = await apiRequest('/users');
            authService.setUser(profile);
            set({
              isAuthenticated: true,
              user: profile,
              loading: false,
              error: null,
            });
            return;
          }
        } catch (err) {
          console.log('[authStore] Auth check failed:', err?.message);
        }
        set({
          isAuthenticated: false,
          user: null,
          loading: false,
          error: null,
        });
      },

      clearError: () => set({ error: null }),

      updateUser: (userData) => {
        const currentUser = get().user;
        const updatedUser = { ...currentUser, ...userData };
        authService.setUser(updatedUser);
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
      name: 'auth-storage',
      partialize: (state) => ({
        isAuthenticated: state.isAuthenticated,
        user: state.user,
      }),
    },
  ),
);

if (typeof window !== 'undefined') {
  window.addEventListener('auth-logout', () => {
    console.log('[AuthStore] Received auth-logout event');
    const store = useAuthStore.getState();
    store.forceLogout();
    localStorage.removeItem('auth-storage');
    window.location.reload();
  });
}

export const useIsAuthenticated = () => useAuthStore((state) => state.isAuthenticated);
export const useUser = () => useAuthStore((state) => state.user);
export const useAuthLoading = () => useAuthStore((state) => state.loading);
export const useAuthError = () => useAuthStore((state) => state.error);

export default useAuthStore;
