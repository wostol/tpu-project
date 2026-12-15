// components/AuthInitializer.jsx
// Зовёт checkAuth() на mount (proactive проверка при входе на сайт) и показывает
// ProfileSkeleton пока loading=true. loading стартует true и сбрасывается только
// когда бэкенд подтвердит сессию — UI не показывает «вышли» при валидной куке.
// Фаза 5 (F-012): returnUrl проходит валидацию safeReturnUrl — защита от
// open redirect (//evil.com). Фаза 5 (F-014): логи через logger.
import { useEffect, useRef } from "react";
import useAuthStore from "./auth/authStore";
import { useLocation, useNavigate } from "react-router-dom";
import { ProfileSkeleton } from "./components/ui/Skeleton";
import { safeReturnUrl } from "./config";
import { log } from "./lib/logger";

const AuthInitializer = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { checkAuth, handleAuthCallback, loading, isAuthenticated } =
    useAuthStore();
  const processedRef = useRef(false);

  // Багфикс «после входа шапка не обновляется»: на странице OAuth-колбэка
  // (?code=…) checkAuth НЕ запускаем. Куки доступа ещё нет (код не обменян),
  // чек гарантированно получает 401 и работает параллельно с
  // handleAuthCallback — отсюда гонка за состояние. Сессию на этой
  // странице устанавливает сам колбэк; checkAuth вернётся на следующих
  // загрузках (или в fallback внутри handleAuthCallback).
  const hasOAuthCode = location.search.includes("code=");

  useEffect(() => {
    if (!hasOAuthCode) checkAuth();
  }, [checkAuth, hasOAuthCode]);

  // B-005: сброс processedRef после логаута — иначе в той же SPA-сессии
  // (без reload) повторный OAuth-callback (?code=) не обработается.
  useEffect(() => {
    if (!isAuthenticated) processedRef.current = false;
  }, [isAuthenticated]);

  useEffect(() => {
    const processCallback = async () => {
      const searchParams = location.search;
      log("[AuthInit] URL params present:", Boolean(searchParams));

      if (
        searchParams &&
        searchParams.includes("code=") &&
        !processedRef.current
      ) {
        processedRef.current = true;
        log("[AuthInit] OAuth code found, processing...");

        const success = await handleAuthCallback(searchParams);

        if (success) {
          window.history.replaceState({}, document.title, location.pathname);
          const rawReturnUrl =
            sessionStorage.getItem("returnUrl") || "/profile";
          sessionStorage.removeItem("returnUrl");
          // F-012: только локальные пути (/, но не //) — иначе fallback.
          const returnUrl = safeReturnUrl(rawReturnUrl, "/profile");
          log("[AuthInit] Redirecting to local path");
          navigate(returnUrl);
        } else {
          log("[AuthInit] Authorization failed");
          navigate("/");
        }
      }
    };

    if (hasOAuthCode || !loading) {
      processCallback();
    }
  }, [location, handleAuthCallback, navigate, loading, hasOAuthCode]);

  if (loading) {
    return <ProfileSkeleton />;
  }

  return children;
};

export default AuthInitializer;
