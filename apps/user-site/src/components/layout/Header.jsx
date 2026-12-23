/* Header.jsx — переписан (поведение сохранено: GSAP-шапка, drawer, inert,
   быстрый кластер, skip-link, спрайт). Панели колокола/аватара позиционируются
   собственным хуком useAnchoredPanel и живут в portal на body. */
import React, { useState, useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import gsap from "gsap";
import useAuth from "../../auth/useAuth";
import logo from "../../image/lionsib.svg";
import "./Header.css";
import { useCartStore, cartTotalCount } from "../../Shop/cartStore.js";
import NotificationsBell from "./NotificationsBell";
import AvatarMenu from "./AvatarMenu";
import ThemeToggle from "../../theme/ThemeToggle";

/* ---------- Навигация ---------- */
const NAV_ITEMS = [
  { to: "/", label: "Главная", isActive: (p) => p === "/" },
  {
    to: "/events",
    label: "Мероприятия",
    isActive: (p) => p.startsWith("/events"),
  },
  { to: "/shop", label: "Магазин", isActive: (p) => p.startsWith("/shop") },
  {
    to: "/levels",
    label: "Правила и уровни",
    isActive: (p) => p.startsWith("/levels"),
  },
];

const MOBILE_QUERY = "(max-width: 768px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/* ---------- утилиты ---------- */
function useMediaQuery(query) {
  const [matches, setMatches] = useState(
    () => typeof window !== "undefined" && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = (e) => setMatches(e.matches);
    setMatches(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
}

/* ---------- Pill ---------- */
const Pill = ({ to, icon, label, active, badge = 0, onClick }) => (
  <Link
    to={to}
    data-pill=""
    className={`pill${active ? " is-active" : ""}`}
    aria-current={active ? "page" : undefined}
    aria-label={badge > 0 ? `${label}: ${badge}` : label}
    data-tip={label}
    onClick={onClick}
  >
    {icon && (
      <span className="pill__icon" aria-hidden="true">
        <svg
          className="pill__svg"
          width={22}
          height={22}
          viewBox="0 0 24 24"
          aria-hidden="true"
          focusable="false"
        >
          <use href={`#${icon}`} />
        </svg>
      </span>
    )}
    <span className="pill__label">{label}</span>
    {badge > 0 && (
      <span className="pill__badge" aria-hidden="true">
        {badge > 99 ? "99+" : badge}
      </span>
    )}
  </Link>
);

/* ---------- Header ---------- */
const Header = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, user, login, logout, loading } = useAuth();
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const reducedMotion = useMediaQuery(REDUCED_MOTION_QUERY);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  const rawCartCount = useCartStore((s) => cartTotalCount(s.items));
  const cartCount = isAuthenticated ? rawCartCount : 0;

  const headerRef = useRef(null);
  const brandRef = useRef(null);
  const navRef = useRef(null);
  const mainGroupRef = useRef(null);
  const actionsGroupRef = useRef(null);
  const mainIndicatorRef = useRef(null);
  const actionsIndicatorRef = useRef(null);
  const overlayRef = useRef(null);
  const burgerRef = useRef(null);
  const quickRef = useRef(null);
  const syncRef = useRef(null);
  const isFirstRun = useRef(true);
  const drawerTouched = useRef(false);

  const closeMenu = () => setIsMenuOpen(false);

  /* ---------- тень при скролле (с гистерезисом) ---------- */
  useEffect(() => {
    let raf = 0;
    let currentScrolled = false;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const scrollY = window.scrollY;
        const shouldBeScrolled = currentScrolled ? scrollY > 10 : scrollY > 30;
        if (shouldBeScrolled !== currentScrolled) {
          currentScrolled = shouldBeScrolled;
          setIsScrolled(shouldBeScrolled);
        }
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  /* ---------- закрываем drawer при смене маршрута ---------- */
  useEffect(() => {
    setIsMenuOpen(false);
  }, [location.pathname]);

  /* ---------- блокировка скролла при открытом drawer ----------
     Блокируем корневой скроллер (html): overflow:hidden на body не
     распространяется на viewport из-за overflow-x:clip. Шапка на время
     блокировки фиксируется position:fixed, место в потоке компенсируется
     padding-top у body — контент не дёргается. */
  useEffect(() => {
    if (!(isMobile && isMenuOpen)) return;
    const root = document.documentElement;
    const body = document.body;
    const header = headerRef.current;
    const scrollY = window.scrollY;
    const prevHtmlOverflow = root.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevHeaderCss = header?.style.cssText ?? "";
    const prevBodyPaddingTop = body.style.paddingTop;
    root.style.overflow = "hidden";
    body.style.overflow = "hidden";
    if (header) {
      header.style.position = "fixed";
      header.style.top = "0";
      header.style.left = "0";
      body.style.paddingTop = `${header.offsetHeight}px`;
    }
    return () => {
      root.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      if (header) header.style.cssText = prevHeaderCss;
      body.style.paddingTop = prevBodyPaddingTop;
      if (window.scrollY !== scrollY) window.scrollTo(0, scrollY);
    };
  }, [isMobile, isMenuOpen]);

  /* ---------- Esc + ловушка фокуса в открытом drawer ---------- */
  useEffect(() => {
    if (!(isMobile && isMenuOpen)) return;
    const burger = burgerRef.current;
    const nav = navRef.current;
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setIsMenuOpen(false);
        burger?.focus({ preventScroll: true });
        return;
      }
      if (e.key !== "Tab" || !nav) return;
      const focusables = Array.from(
        nav.querySelectorAll(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement;
      if (e.shiftKey) {
        if (current === first || !focusables.includes(current)) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (current === last || !focusables.includes(current)) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMobile, isMenuOpen]);

  /* ---------- inert: drawer вне a11y-дерева, когда закрыт ---------- */
  useEffect(() => {
    const nav = navRef.current;
    const brand = brandRef.current;
    const quick = quickRef.current;
    const hidden = isMobile && isMenuOpen;
    if (nav) nav.inert = isMobile && !isMenuOpen;
    if (brand) brand.inert = hidden;
    if (quick) quick.inert = hidden;
    return () => {
      if (nav) nav.inert = false;
      if (brand) brand.inert = false;
      if (quick) quick.inert = false;
    };
  }, [isMobile, isMenuOpen]);

  /* ---------- GSAP: появление шапки + индикатор-плашка ---------- */
  useLayoutEffect(() => {
    if (loading) return;
    const nav = navRef.current;
    if (!nav) return;
    const groups = [
      { list: mainGroupRef.current, indicator: mainIndicatorRef.current },
      { list: actionsGroupRef.current, indicator: actionsIndicatorRef.current },
    ].filter((g) => Boolean(g.list && g.indicator));

    const sync = (animate = true) => {
      groups.forEach(({ list, indicator }) => {
        const active = list.querySelector(".pill.is-active");
        const positioned = window.getComputedStyle(list).position !== "static";
        let x = 0;
        let w = 0;
        if (active) {
          if (positioned) {
            x = active.offsetLeft;
            w = active.offsetWidth;
          } else {
            const rA = active.getBoundingClientRect();
            const rL = list.getBoundingClientRect();
            x = rA.left - rL.left + list.scrollLeft;
            w = rA.width;
          }
        }
        const dur = animate && !reducedMotion ? 0.45 : 0;
        if (!active) {
          gsap.to(indicator, {
            opacity: 0,
            duration: animate && !reducedMotion ? 0.2 : 0,
            ease: "power2.out",
          });
          return;
        }
        gsap.to(indicator, {
          x,
          width: w,
          opacity: 1,
          duration: dur,
          ease: "power3.out",
        });
      });
    };

    syncRef.current = sync;

    if (isMobile) {
      groups.forEach(({ indicator }) =>
        gsap.set(indicator, { clearProps: "all" }),
      );
      return;
    }

    if (isFirstRun.current) {
      isFirstRun.current = false;
      sync(false);
      if (reducedMotion) return;
      const inner = headerRef.current?.querySelector(".header__inner");
      const pills = Array.from(nav.querySelectorAll("[data-pill]"));
      const indicators = groups.map((g) => g.indicator);
      const tl = gsap.timeline({ defaults: { ease: "power3.out" } });
      tl.fromTo(
        inner,
        { y: -12, autoAlpha: 0 },
        {
          y: 0,
          autoAlpha: 1,
          duration: 0.55,
          clearProps: "transform,opacity,visibility",
        },
        0,
      )
        .fromTo(
          pills,
          { y: -8, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.4,
            stagger: 0.04,
            clearProps: "transform,opacity,visibility",
          },
          0.12,
        )
        .fromTo(
          indicators,
          { autoAlpha: 0 },
          { autoAlpha: 1, duration: 0.35 },
          0.35,
        );
      return;
    }
    sync();
  }, [location.pathname, isMobile, loading, isAuthenticated, reducedMotion]);

  /* ---------- ресайз: мгновенная переброска индикатора ---------- */
  useEffect(() => {
    if (isMobile || loading) return;
    const nav = navRef.current;
    if (!nav) return;
    let raf = 0;
    let lastW = window.innerWidth;
    const onResize = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const instant = Math.abs(window.innerWidth - lastW) > 2;
        lastW = window.innerWidth;
        syncRef.current?.(!instant);
      });
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(nav);
    window.addEventListener("resize", onResize);
    document.fonts?.ready.then(onResize).catch(() => undefined);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", onResize);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [isMobile, loading]);

  /* ---------- мобильный drawer ---------- */
  useLayoutEffect(() => {
    const nav = navRef.current;
    const overlay = overlayRef.current;
    if (!nav || !overlay) return;
    if (!isMobile) {
      gsap.set([nav, overlay], { clearProps: "all" });
      gsap.set(nav.querySelectorAll("[data-pill]"), {
        clearProps: "transform,opacity,visibility",
      });
      drawerTouched.current = false;
      return;
    }
    const k = reducedMotion ? 0 : 1;
    if (!isMenuOpen && !drawerTouched.current) {
      gsap.set(nav, { xPercent: 100, visibility: "hidden" });
      gsap.set(overlay, { opacity: 0, visibility: "hidden" });
      return;
    }
    const items = nav.querySelectorAll("[data-pill]");
    if (isMenuOpen) {
      drawerTouched.current = true;
      gsap.set([nav, overlay], { visibility: "visible" });
      const tl = gsap.timeline();
      tl.fromTo(
        overlay,
        { autoAlpha: 0 },
        { autoAlpha: 1, duration: 0.25 * k, ease: "none" },
        0,
      )
        .fromTo(
          nav,
          { xPercent: 100 },
          { xPercent: 0, duration: 0.45 * k, ease: "power4.out" },
          0,
        )
        .fromTo(
          items,
          { y: 18, autoAlpha: 0 },
          {
            y: 0,
            autoAlpha: 1,
            duration: 0.3 * k,
            stagger: 0.045 * k,
            ease: "power2.out",
            clearProps: "transform,opacity,visibility",
          },
          0.1 * k,
        );
      requestAnimationFrame(() => {
        const first = nav.querySelector("a[href], button:not([disabled])");
        first?.focus({ preventScroll: true });
      });
      return () => tl.kill();
    }
    const tl = gsap.timeline();
    tl.to(nav, { xPercent: 100, duration: 0.3 * k, ease: "power3.in" })
      .to(overlay, { autoAlpha: 0, duration: 0.22 * k, ease: "none" }, 0)
      .set([nav, overlay], { visibility: "hidden" });
    return () => tl.kill();
  }, [isMenuOpen, isMobile, reducedMotion]);

  /* ---------- handlers ---------- */
  const handleLoginClick = () => {
    sessionStorage.setItem("returnUrl", location.pathname + location.search);
    closeMenu();
    login();
  };
  const handleLogoutClick = () => {
    closeMenu();
    logout();
    navigate("/");
  };

  const brand = (
    <Link
      to="/"
      ref={brandRef}
      className="brand"
      onClick={closeMenu}
      aria-label="Спортклуб ТПУ — на главную"
    >
      <img src={logo} alt="" className="brand__logo" width={44} height={44} />
      <span className="brand__text">
        <span className="brand__title">СПОРТКЛУБ ТПУ</span>
        <span className="brand__subtitle">Программа лояльности</span>
      </span>
    </Link>
  );

  /* Drawer + overlay на мобиле — portal в body: backdrop-filter шапки
     создаёт containing block для fixed-потомков, портал выносит drawer
     из контекста шапки. На десктопе навигация — inline в шапке. */
  const navNode = (
    <nav
      className="main-nav"
      id="primary-navigation"
      ref={navRef}
      aria-label="Основная навигация"
      role={isMobile ? "dialog" : undefined}
      aria-modal={isMobile && isMenuOpen ? "true" : undefined}
    >
      {/* Шапка drawer: брендблок + кнопка закрытия */}
      <div className="drawer-head">
        <div className="drawer-brand">
          <img
            src={logo}
            alt=""
            className="drawer-brand__logo"
            width={40}
            height={40}
          />
          <span className="drawer-brand__text">
            <span className="drawer-brand__title">СПОРТКЛУБ ТПУ</span>
            <span className="drawer-brand__subtitle">Программа лояльности</span>
          </span>
        </div>
        <button
          type="button"
          className="drawer-close"
          onClick={closeMenu}
          aria-label="Закрыть меню"
        >
          <svg
            width={22}
            height={22}
            viewBox="0 0 24 24"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M6 6l12 12M18 6 6 18"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>

      {/* Разделы сайта */}
      <ul className="nav-group nav-group--main" ref={mainGroupRef}>
        <li
          className="nav-indicator"
          ref={mainIndicatorRef}
          aria-hidden="true"
        />
        {NAV_ITEMS.map((item) => (
          <li className="nav-group__item" key={item.to}>
            <Pill
              to={item.to}
              label={item.label}
              active={item.isActive(location.pathname)}
              onClick={closeMenu}
            />
          </li>
        ))}
      </ul>

      <span className="nav-divider" aria-hidden="true" />

      {/* Личные действия — только десктоп */}
      {!isMobile && (
        <ul className="nav-group nav-group--actions" ref={actionsGroupRef}>
          <li
            className="nav-indicator"
            ref={actionsIndicatorRef}
            aria-hidden="true"
          />
          <li className="nav-group__item">
            <ThemeToggle />
          </li>
          <li className="nav-group__item">
            {isAuthenticated && <NotificationsBell />}
          </li>
          <li className="nav-group__item">
            <Pill
              to="/cart"
              icon="icon-cart"
              label="Корзина"
              active={location.pathname === "/cart"}
              badge={cartCount}
              onClick={closeMenu}
            />
          </li>
          <li className="nav-group__item">
            {isAuthenticated ? (
              <AvatarMenu user={user} onLogout={handleLogoutClick} />
            ) : (
              <button
                type="button"
                data-pill=""
                className="pill pill--cta"
                onClick={handleLoginClick}
                aria-label="Войти"
                data-tip="Войти"
              >
                <span className="pill__icon" aria-hidden="true">
                  <svg
                    className="pill__svg"
                    width={22}
                    height={22}
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <use href="#icon-login" />
                  </svg>
                </span>
                <span className="pill__label">Войти</span>
              </button>
            )}
          </li>
        </ul>
      )}

      {/* Гость на мобиле: CTA внизу панели */}
      {isMobile && !isAuthenticated && (
        <ul className="nav-group nav-group--actions">
          <li className="nav-group__item">
            <button
              type="button"
              data-pill=""
              className="pill pill--cta"
              onClick={handleLoginClick}
            >
              <span className="pill__icon" aria-hidden="true">
                <svg
                  className="pill__svg"
                  width={22}
                  height={22}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                >
                  <use href="#icon-login" />
                </svg>
              </span>
              <span className="pill__label">Войти</span>
            </button>
          </li>
        </ul>
      )}

      {/* Личное меню в drawer (мобильный) */}
      {isMobile && isAuthenticated && (
        <ul className="nav-group nav-group--personal">
          <li className="nav-group__item">
            <Pill
              to="/favorites"
              icon="icon-calendar"
              label="Мои мероприятия"
              active={location.pathname === "/favorites"}
              onClick={closeMenu}
            />
          </li>
          <li className="nav-group__item">
            <Pill
              to="/profile"
              icon="icon-profile"
              label="Профиль"
              active={
                location.pathname === "/profile" &&
                !new URLSearchParams(location.search).get("tab")
              }
              onClick={closeMenu}
            />
          </li>
          <li className="nav-group__item">
            <Pill
              to="/profile?tab=orders"
              icon="icon-bag"
              label="Заказы"
              active={
                location.pathname === "/profile" &&
                new URLSearchParams(location.search).get("tab") === "orders"
              }
              onClick={closeMenu}
            />
          </li>
          <li className="nav-group__item">
            <Pill
              to="/profile?tab=settings"
              icon="icon-settings"
              label="Настройки"
              active={
                location.pathname === "/profile" &&
                new URLSearchParams(location.search).get("tab") === "settings"
              }
              onClick={closeMenu}
            />
          </li>
          <li className="nav-group__item">
            <button
              type="button"
              data-pill=""
              className="pill pill--logout"
              onClick={handleLogoutClick}
            >
              <span className="pill__icon" aria-hidden="true">
                <svg
                  className="pill__svg"
                  width={22}
                  height={22}
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  focusable="false"
                >
                  <use href="#icon-logout" />
                </svg>
              </span>
              <span className="pill__label">Выйти</span>
            </button>
          </li>
        </ul>
      )}
    </nav>
  );

  const overlayNode = (
    <div
      className="menu-overlay"
      ref={overlayRef}
      onClick={closeMenu}
      aria-hidden="true"
    />
  );

  if (loading) {
    return (
      <header className="header" ref={headerRef}>
        <a href="#app-main" className="skip-link">
          К основному содержимому
        </a>
        <div className="header__container">
          <div className="header__inner">
            <div className="brand brand--skeleton">{brand}</div>
          </div>
        </div>
      </header>
    );
  }

  return (
    <header
      className={`header${isScrolled ? " is-scrolled" : ""}`}
      ref={headerRef}
    >
      <a href="#app-main" className="skip-link">
        К основному содержимому
      </a>
      <div className="header__container">
        <div className="header__inner">
          {brand}

          {/* Мобильный быстрый кластер: колокол и корзина в баре шапки */}
          {isMobile && (
            <div className="header-quick" ref={quickRef}>
              <ThemeToggle />
              {isAuthenticated && <NotificationsBell />}
              <Pill
                to="/cart"
                icon="icon-cart"
                label="Корзина"
                active={location.pathname === "/cart"}
                badge={cartCount}
                onClick={closeMenu}
              />
            </div>
          )}

          <button
            type="button"
            ref={burgerRef}
            className={`burger${isMenuOpen ? " is-open" : ""}`}
            onClick={() => setIsMenuOpen((open) => !open)}
            aria-label={isMenuOpen ? "Закрыть меню" : "Открыть меню"}
            aria-expanded={isMenuOpen}
            aria-controls="primary-navigation"
          >
            <span className="burger__line" />
            <span className="burger__line" />
            <span className="burger__line" />
          </button>

          {isMobile ? (
            createPortal(
              <>
                {overlayNode}
                {navNode}
              </>,
              document.body,
            )
          ) : (
            <>
              {navNode}
              {overlayNode}
            </>
          )}
        </div>
      </div>
      <IconSprite />
    </header>
  );
};

const IconSprite = () => (
  <svg
    className="icon-sprite"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <symbol id="icon-home" viewBox="0 0 24 24">
        <path d="M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z" fill="currentColor" />
      </symbol>
      <symbol id="icon-calendar" viewBox="0 0 24 24">
        <path
          d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V8h14v11zM7 10h5v5H7v-5z"
          fill="currentColor"
        />
      </symbol>
      <symbol id="icon-bag" viewBox="0 0 24 24">
        <path
          d="M18 6h-2c0-2.21-1.79-4-4-4S8 3.79 8 6H6c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8c0-1.1-.9-2-2-2zm-6-2c1.1 0 2 .9 2 2h-4c0-1.1.9-2 2-2zm6 16H6V8h12v12zm-6-9c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2z"
          fill="currentColor"
        />
      </symbol>
      <symbol id="icon-heart" viewBox="0 0 32 30">
        <path
          d="M28.69 3.21a8.4 8.4 0 0 0-11.17 0L16 4.66l-1.52-1.45a8.4 8.4 0 0 0-11.17 0 7.6 7.6 0 0 0 0 10.67l1.52 1.45L16 26l11.17-10.67 1.52-1.45a7.6 7.6 0 0 0 0-10.67Z"
          fill="currentColor"
        />
      </symbol>
      <symbol id="icon-cart" viewBox="0 0 24 24">
        <path
          d="M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96 0 1.1.9 2 2 2h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49c.08-.14.12-.31.12-.48 0-.55-.45-1-1-1H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z"
          fill="currentColor"
        />
      </symbol>
      <symbol id="icon-profile" viewBox="0 0 24 24">
        <path
          d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"
          fill="currentColor"
        />
      </symbol>
      <symbol id="icon-login" viewBox="0 0 24 24">
        <path
          d="M10.09 15.59 11.5 17l5-5-5-5-1.41 1.41L12.67 11H3v2h9.67l-2.58 2.59zM19 3H5c-1.11 0-2 .9-2 2v4h2V5h14v14H5v-4H3v4c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z"
          fill="currentColor"
        />
      </symbol>
      <symbol id="icon-rules" viewBox="0 0 24 24">
        <path
          d="M7.21 15 5 22l7-3 7 3-2.21-7M12 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12zm0 3.2.9 1.83 2.02.3-1.46 1.42.34 2.01L12 9.8l-1.8.95.34-2.01-1.46-1.43 2.02-.29L12 5.2z"
          fill="currentColor"
        />
      </symbol>
      <symbol id="icon-settings" viewBox="0 0 24 24">
        <path
          d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58ZM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2Z"
          fill="currentColor"
        />
      </symbol>
      <symbol id="icon-bell" viewBox="0 0 24 24">
        <path
          d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.63-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.64 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2zm-2 1H8v-6c0-2.48 1.51-4.5 4-4.5s4 2.02 4 4.5v6z"
          fill="currentColor"
        />
      </symbol>
      <symbol id="icon-logout" viewBox="0 0 24 24">
        <path
          d="M17 7l-1.41 1.41L18.17 11H8v2h10.17l-2.58 2.59L17 17l5-5-5-5zM4 5h8V3H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h8v-2H4V5z"
          fill="currentColor"
        />
      </symbol>
    </defs>
  </svg>
);

export default Header;
