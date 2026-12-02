import { useEffect } from "react";
import { useLocation } from "react-router-dom";

/*
 * ScrollToHash — плавная прокрутка при клиентской навигации.
 *
 * УЛУЧШЕНИЕ (задача 3): применяется ко ВСЕМ страницам, потому что компонент
 * вставлен один раз в App.jsx внутри <Router> рядом с <Routes>. Не нужно
 * добавлять его на каждую страницу вручную.
 *
 * Поведение:
 *   - смена маршрута БЕЗ якоря → плавная прокрутка наверх страницы
 *     (раньше было behavior:'auto' — мгновенно, «прыгало»);
 *   - смена ?параметров (вкладки профиля /profile?tab=...) → тоже наверх;
 *   - есть якорь (#how-it-works, #rules) → плавная прокрутка к элементу
 *     с учётом высоты фиксированного хедера, с повторными попытками
 *     (секция может появиться позже — данные грузятся асинхронно);
 *   - prefers-reduced-motion → мгновенная прокрутка без анимации.
 */

const ScrollToHash = ({ offset = 88 }) => {
  const { pathname, search, hash } = useLocation();

  useEffect(() => {
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (!hash) {
      window.scrollTo({
        top: 0,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
      return;
    }

    const targetId = decodeURIComponent(hash.slice(1));
    if (!targetId) return;

    let attempts = 0;
    let rafId = 0;

    const tryScroll = () => {
      const element = document.getElementById(targetId);
      if (element) {
        const top =
          element.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({
          top,
          behavior: prefersReducedMotion ? "auto" : "smooth",
        });
        return;
      }
      if (attempts++ < 60) {
        rafId = requestAnimationFrame(tryScroll);
      }
    };

    tryScroll();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [pathname, search, hash, offset]);

  return null;
};

export default ScrollToHash;
