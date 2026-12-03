// components/AuthInitializer.jsx
// Зовёт checkAuth() на mount (proactive проверка при входе на сайт) и показывает
// ProfileSkeleton пока loading=true. loading стартует true и сбрасывается только
// когда бэкенд подтвердит сессию — UI не показывает «вышли» при валидной куке.
import { useEffect, useRef } from 'react';
import useAuthStore from './auth/authStore';
import { useLocation, useNavigate } from 'react-router-dom';
import { ProfileSkeleton } from './component/Skeleton';


const AuthInitializer = ({ children }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { checkAuth, handleAuthCallback, loading, isAuthenticated } = useAuthStore();
  const processedRef = useRef(false);

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // B-005: сброс processedRef после логаута — иначе в той же SPA-сессии
  // (без reload) повторный OAuth-callback (?code=) не обработается.
  useEffect(() => {
    if (!isAuthenticated) processedRef.current = false;
  }, [isAuthenticated]);

  useEffect(() => {
    const processCallback = async () => {
      const searchParams = location.search;
      console.log('🔍 Параметры URL:', searchParams);

      if (searchParams && searchParams.includes('code=') && !processedRef.current) {
        processedRef.current = true;
        console.log('✅ Найден код авторизации, обрабатываю...');

        const success = await handleAuthCallback(searchParams);

        if (success) {
          window.history.replaceState({}, document.title, location.pathname);
          const returnUrl = sessionStorage.getItem('returnUrl') || '/profile';
          sessionStorage.removeItem('returnUrl');
          console.log('➡️ Перенаправление на:', returnUrl);
          navigate(returnUrl);
        } else {
          console.log('❌ Авторизация не удалась');
          navigate('/');
        }
      }
    };

    if (!loading) {
      processCallback();
    }
  }, [location, handleAuthCallback, navigate, loading]);

  if (loading) {
    return <ProfileSkeleton />;
  }

  return children;
};

export default AuthInitializer;
