import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";

/**
 * AvatarMenu — меню аватара в шапке (аудит §3).
 *
 * Правый кластер шапки разгружен: «Мои мероприятия» и «Профиль» больше не
 * текстовые пункты навигации — они свернуты в меню аватара вместе с
 * «Заказы», «Настройками» и выходом. Шапка = 4 страницы + иконки
 * (колокол, корзина, аватар). Баланс в шапку сайта не выносится
 * (решение владельца).
 *
 * Поведение как у колокола: portal-дропдаун в document.body, Esc, клик
 * мимо и смена маршрута закрывают, фокус — на первый пункт. На мобиле
 * (≤768px, если меню отрендерено в баре) — полноширинная панель ПОД
 * ШАПКОЙ (класс avatar-menu--mobile, позицию задаёт CSS) с внутренней
 * прокруткой списка; десктоп — прежний JS-инлайн под кнопкой.
 */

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

  // Смена маршрута закрывает меню (навигация могла случиться не отсюда).
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const onDocClick = (e) => {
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
        btnRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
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

  const toggle = () => setOpen((prev) => !prev);

  const go = (to) => {
    setOpen(false);
    navigate(to);
  };

  const logout = () => {
    setOpen(false);
    onLogout?.();
  };

  /* Позиция панели: на десктопе — под кнопкой (JS-инлайн), на мобиле —
     полноширинная панель под шапкой (класс avatar-menu--mobile, позицию
     задаёт CSS), инлайн-позиция не задаётся. */
  const rect =
    !isMobile && open ? btnRef.current?.getBoundingClientRect() : null;
  const panelStyle = rect
    ? {
        top: rect.bottom + 10,
        left: Math.max(12, Math.min(rect.left, window.innerWidth - 232)),
      }
    : undefined;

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
            className={`avatar-menu${isMobile ? " avatar-menu--mobile" : ""}`}
            ref={panelRef}
            style={panelStyle}
            role="menu"
            aria-label="Меню профиля"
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
