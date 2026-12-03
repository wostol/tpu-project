import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

/*
ScrollToHash — прокрутка при клиентской навигации.
Вставлен один раз в App.jsx внутри <Router> рядом с <Routes>.

Поведение:
- новый pathname без якоря → плавно наверх;
- есть #якорь → прокрутка к элементу с учётом фиксированного хедера,
  с повторными попытками (секция может появиться после загрузки данных);
- сменились только ?параметры (вкладки профиля /profile?tab=...) →
  НЕ наверх: прокрутка к якорю контента вкладок (searchAnchor),
  чтобы пользователь видел меняющийся контент, а не блок баллов;
  якорь не найден → позиция сохраняется, прыжка нет;
- убрали #якорь на той же странице → наверх;
- prefers-reduced-motion → мгновенно, без анимации.

searchBehavior: "anchor" (по умолчанию) | "keep" | "top".
*/
const ScrollToHash = ({
  offset = 88,
  searchBehavior = "anchor",
  searchAnchor = "[data-search-scroll]",
}) => {
  const { pathname, search, hash } = useLocation();
  const prev = useRef({ pathname, search, hash });

  useEffect(() => {
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const behavior = reduce ? "auto" : "smooth";

    const scrollToTop = () => window.scrollTo({ top: 0, behavior });
    const scrollToElement = (el) => {
      const top = el.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: Math.max(top, 0), behavior });
    };

    const prevLoc = prev.current;
    const pathnameChanged = pathname !== prevLoc.pathname;
    const searchChanged = search !== prevLoc.search;
    const hashChanged = hash !== prevLoc.hash;
    prev.current = { pathname, search, hash };

    /* 1) якорь в URL — всегда приоритет */
    if (hash) {
      const targetId = decodeURIComponent(hash.slice(1));
      if (!targetId) return;
      let attempts = 0;
      let rafId = 0;
      const tryScroll = () => {
        const el = document.getElementById(targetId);
        if (el) {
          scrollToElement(el);
          return;
        }
        if (attempts++ < 60) rafId = requestAnimationFrame(tryScroll);
      };
      tryScroll();
      return () => {
        if (rafId) cancelAnimationFrame(rafId);
      };
    }

    /* 2) новая страница — наверх */
    if (pathnameChanged) {
      scrollToTop();
      return;
    }

    /* 3) сменились только ?параметры — вкладки, не новая страница */
    if (searchChanged) {
      if (searchBehavior === "top") {
        scrollToTop();
        return;
      }
      if (searchBehavior === "anchor") {
        /* кадр, чтобы новая вкладка успела отрендериться */
        const rafId = requestAnimationFrame(() => {
          const el = document.querySelector(searchAnchor);
          if (el) scrollToElement(el);
          /* якоря нет — остаёмся на месте */
        });
        return () => cancelAnimationFrame(rafId);
      }
      return; /* "keep" */
    }

    /* 4) убрали якорь на той же странице — наверх, как раньше */
    if (hashChanged) scrollToTop();
  }, [pathname, search, hash, offset, searchBehavior, searchAnchor]);

  return null;
};

export default ScrollToHash;
