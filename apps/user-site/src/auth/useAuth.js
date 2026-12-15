// hooks/useAuth.js
import useAuthStore from "./authStore";

// Задача 1: добавлен isLoading — для скелетона во время checkAuth.
const useAuth = () => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const user = useAuthStore((state) => state.user);
  const loading = useAuthStore((state) => state.loading);
  const error = useAuthStore((state) => state.error);
  const login = useAuthStore((state) => state.login);
  const logout = useAuthStore((state) => state.logout);
  const clearError = useAuthStore((state) => state.clearError);
  const updateUser = useAuthStore((state) => state.updateUser);
  // Багфикс «шапка не обновляется после входа/покупки»: лёгкое обновление
  // профиля без скелетона — доступно компонентам (Header, CartPage, DevLogin).
  const refreshUser = useAuthStore((state) => state.refreshUser);

  return {
    isAuthenticated,
    user,
    loading,
    isLoading: loading, // задача 1: alias для семантики скелетона
    error,
    login,
    logout,
    clearError,
    updateUser,
    refreshUser,
  };
};

export default useAuth;
