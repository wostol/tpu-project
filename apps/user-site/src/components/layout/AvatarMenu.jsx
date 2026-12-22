/* AvatarMenu.jsx — переписан. Меню аватара в шапке (аудит §3).
   Позиционирование: useAnchoredPanel (inline-end + кламп +跟随 за шапкой).
   На мобиле (≤768px, если меню отрендерено в баре) — полноширинная панель
   ПОД ШАПКОЙ (avatar-menu--mobile, позицию задаёт CSS).
   Esc / клик мимо / смена маршрута / уход фокуса — закрывают;
   фокус на первый пункт; стрелки/Home/End — навигация по role="menu". */
import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import useAnchoredPanel from "./useAnchoredPanel";

const MOBILE_QUERY = "(max-width: 768px)";

const useIsMobile = () => {
  const [mobile, setMobile] = useState(
    () =>
      typeof window !== "undefined" && window.matchMedia(MOBILE_QUERY).matches,
  );
  useEffect(() => {
    const mql = window.matchMedia(MOBILE_QUERY);
    const onChange = (e) => setMobile(e.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, []);
  return mobile;
};

const initialsOf = (user) => {
  const first = String(user?.firstName ?? "").trim();
  const last = String(user?.lastName ?? "").trim();
  const ini = `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();
  return ini || null;
};

const AvatarMenu = ({ user, onLogout }) => {
  const [open, setOpen] = useState(false);
  const btnRef = useRef(null);
  const panelRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();
  const initials = initialsOf(user);

  const panelStyle = useAnchoredPanel({
    open,
    enabled: !isMobile,
    anchorRef: btnRef,
    panelRef,
  });

  // Смена маршрута закрывает меню (навигация могла случиться не отсюда).
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  // Клик мимо — закрыть; Esc — закрыть и вернуть фокус на кнопку;
  // стрелки/Home/End — перемещение по пунктам меню.
  useEffect(() => {
    if (!open) return undefined;
    const onDocMouseDown = (e) => {
      if (
        panelRef.current &&
        !panelRef.current.contains(e.target) &&
        btnRef.current &&
        !btnRef.current.contains(e.target)
      ) {
        setOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        setOpen(false);
        btnRef.current?.focus({ preventScroll: true });
        return;
      }
      const panel = panelRef.current;
      if (!panel) return;
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
      const items = Array.from(panel.querySelectorAll('[role="menuitem"]'));
      if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement);
      let next;
      if (e.key === "Home") next = 0;
      else if (e.key === "End") next = items.length - 1;
      else if (e.key === "ArrowDown") next = i < 0 ? 0 : (i + 1) % items.length;
      else
        next = i < 0 ? items.length - 1 : (i - 1 + items.length) % items.length;
      items[next].focus({ preventScroll: true });
    };
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Фокус на первый пункт меню — как у колокола (аудит §3).
  useEffect(() => {
    if (!open) return undefined;
    const t = setTimeout(() => {
      panelRef.current
        ?.querySelector(".avatar-menu__item")
        ?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(t);
  }, [open]);

  // Фокус ушёл из панели и не на кнопку — меню закрывается (без кражи фокуса).
  const onPanelFocusOut = (e) => {
    const next = e.relatedTarget;
    if (!next) return;
    if (panelRef.current?.contains(next) || btnRef.current?.contains(next))
      return;
    setOpen(false);
  };

  const toggle = () => setOpen((prev) => !prev);
  const go = (to) => {
    setOpen(false);
    navigate(to);
  };
  const logout = () => {
    setOpen(false);
    onLogout?.();
  };

  return (
    <>
      <button
        type="button"
        ref={btnRef}
        data-pill=""
        data-tip="Профиль"
        className={`pill avatar-btn${open ? " is-open" : ""}`}
        onClick={toggle}
        aria-label="Меню профиля"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="avatar-menu-panel"
      >
        <span className="avatar-btn__circle" aria-hidden="true">
          {initials ?? (
            <svg
              width={20}
              height={20}
              viewBox="0 0 24 24"
              aria-hidden="true"
              focusable="false"
            >
              <use href="#icon-profile" />
            </svg>
          )}
        </span>
      </button>

      {open &&
        createPortal(
          <div
            id="avatar-menu-panel"
            className={`avatar-menu${isMobile ? " avatar-menu--mobile" : ""}`}
            ref={panelRef}
            style={panelStyle}
            role="menu"
            aria-label="Меню профиля"
            onFocusOut={onPanelFocusOut}
          >
            {user && (user.firstName || user.lastName) && (
              <div className="avatar-menu__head">
                <span className="avatar-menu__name">
                  {[user.firstName, user.lastName].filter(Boolean).join(" ")}
                </span>
              </div>
            )}
            <div className="avatar-menu__list">
              <button
                type="button"
                role="menuitem"
                className="avatar-menu__item"
                onClick={() => go("/favorites")}
              >
                {/* Календарь, а не сердце: «Мои мероприятия» — расписание
                    событий, сердце — словарь избранного (аудит P1). */}
                <svg
                  className="avatar-menu__icon"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                >
                  <use href="#icon-calendar" />
                </svg>
                Мои мероприятия
              </button>
              <button
                type="button"
                role="menuitem"
                className="avatar-menu__item"
                onClick={() => go("/profile")}
              >
                <svg
                  className="avatar-menu__icon"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                >
                  <use href="#icon-profile" />
                </svg>
                Профиль
              </button>
              <button
                type="button"
                role="menuitem"
                className="avatar-menu__item"
                onClick={() => go("/profile?tab=orders")}
              >
                <svg
                  className="avatar-menu__icon"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                >
                  <use href="#icon-bag" />
                </svg>
                Заказы
              </button>
              <button
                type="button"
                role="menuitem"
                className="avatar-menu__item"
                onClick={() => go("/profile?tab=settings")}
              >
                <svg
                  className="avatar-menu__icon"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                >
                  <use href="#icon-settings" />
                </svg>
                Настройки
              </button>
              <div className="avatar-menu__divider" aria-hidden="true" />
              <button
                type="button"
                role="menuitem"
                className="avatar-menu__item avatar-menu__item--danger"
                onClick={logout}
              >
                <svg
                  className="avatar-menu__icon"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                >
                  <use href="#icon-logout" />
                </svg>
                Выйти
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};

export default AvatarMenu;
