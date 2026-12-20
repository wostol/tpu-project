import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTheme } from "./ThemeProvider";
import styles from "./ThemeToggle.module.css";

/**
 * ThemeToggle — переключатель тем в шапке (фундамент, DESIGN.md §7).
 *
 * Один инлайн-скрипт в index.html применяет сохранённый выбор до рендера,
 * поэтому кнопка сразу показывает актуальную тему. Меню:
 *   - «Светлая / Тёмная / Как в системе» — radio;
 *   - «Высокий контраст» и «Крупный текст» — переключатели для
 *     слабовидящих (data-contrast / data-font на <html>).
 *
 * Доступность: role="menu", menuitemradio/menuitemcheckbox, стрелки,
 * Home/End, Esc, возврат фокуса на кнопку, закрытие по клику вне меню.
 * Позиция — fixed поверх шапки (portal), с clamp к краям вьюпорта.
 */

const SunIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
    <g stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
      <path d="M12 2.6v2.1M12 19.3v2.1M2.6 12h2.1M19.3 12h2.1M5.4 5.4l1.5 1.5M17.1 17.1l1.5 1.5M18.6 5.4l-1.5 1.5M6.9 17.1l-1.5 1.5" />
    </g>
  </svg>
);

const MoonIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path
      d="M20.4 14.2A8.6 8.6 0 0 1 9.8 3.6a8.6 8.6 0 1 0 10.6 10.6Z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinejoin="round"
    />
  </svg>
);

const SystemIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <rect
      x="3.2"
      y="4.6"
      width="17.6"
      height="12.2"
      rx="1.8"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    />
    <path
      d="M9 20h6M12 16.8V20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
    />
  </svg>
);

const ContrastIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
    <path d="M12 3.8a8.2 8.2 0 0 1 0 16.4Z" fill="currentColor" />
  </svg>
);

const TextSizeIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path
      d="M3.5 18 8.2 6.5h1.6L14.5 18M5.4 14.2h7.1M16.5 18v-6.4M13.9 14.2h5.2"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

const CheckDot = () => (
  <span className={styles.checkDot} aria-hidden="true">
    <span className={styles.checkDotInner} />
  </span>
);

const THEME_ITEMS = [
  { value: "light", label: "Светлая", Icon: SunIcon },
  { value: "dark", label: "Тёмная", Icon: MoonIcon },
  { value: "system", label: "Как в системе", Icon: SystemIcon },
];

const MENU_WIDTH = 248;

const ThemeToggle = ({ className = "" }) => {
  const {
    theme,
    contrast,
    font,
    resolvedTheme,
    setTheme,
    setContrast,
    setFont,
  } = useTheme();
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const menuId = useId();

  const TriggerIcon =
    resolvedTheme === "dark" ? MoonIcon : theme === "system" ? SystemIcon : SunIcon;

  const themeLabel =
    theme === "system"
      ? "как в системе"
      : theme === "dark"
        ? "тёмная"
        : "светлая";

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const left = Math.min(
      Math.max(8, rect.right - MENU_WIDTH),
      Math.max(8, viewportWidth - MENU_WIDTH - 8),
    );
    const menuHeight = menuRef.current?.offsetHeight ?? 260;
    const spaceBelow = viewportHeight - rect.bottom;
    const top =
      spaceBelow < menuHeight + 16 && rect.top > menuHeight + 16
        ? rect.top - menuHeight - 8
        : rect.bottom + 8;
    setPosition({ top, left });
  }, []);

  const closeMenu = useCallback(({ restoreFocus = true } = {}) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus?.();
  }, []);

  // Позиция при открытии и при прокрутке/resize.
  useEffect(() => {
    if (!open) return undefined;
    updatePosition();
    const onReflow = () => updatePosition();
    window.addEventListener("resize", onReflow);
    window.addEventListener("scroll", onReflow, true);
    return () => {
      window.removeEventListener("resize", onReflow);
      window.removeEventListener("scroll", onReflow, true);
    };
  }, [open, updatePosition]);

  // Клик вне меню и Esc.
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      const target = event.target;
      if (menuRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      closeMenu({ restoreFocus: false });
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, closeMenu]);

  const focusItem = (index) => {
    const items = menuRef.current?.querySelectorAll("[role^='menuitem']");
    items?.[index]?.focus?.();
  };

  const onMenuKeyDown = (event) => {
    const items = [
      ...(menuRef.current?.querySelectorAll("[role^='menuitem']") ?? []),
    ];
    const currentIndex = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusItem((currentIndex + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusItem((currentIndex - 1 + items.length) % items.length);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusItem(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusItem(items.length - 1);
    } else if (event.key === "Tab") {
      closeMenu({ restoreFocus: true });
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`${styles.trigger} ${className}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Тема: ${themeLabel}. Настроить тему и контраст`}
        title="Тема и контраст"
        onClick={() => (open ? closeMenu({ restoreFocus: false }) : setOpen(true))}
      >
        <span className={styles.triggerIcon} aria-hidden="true">
          <TriggerIcon />
        </span>
        <span className={styles.triggerBadge} aria-hidden="true">
          {contrast === "high" || font === "large" ? (
            <span className={styles.triggerBadgeDot} />
          ) : null}
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            className={styles.menu}
            style={{ top: position.top, left: position.left, width: MENU_WIDTH }}
            role="menu"
            aria-label="Тема и доступность"
            onKeyDown={onMenuKeyDown}
          >
            <p className={styles.groupLabel} aria-hidden="true">
              Оформление
            </p>
            {THEME_ITEMS.map(({ value, label, Icon }) => (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={theme === value}
                className={`${styles.item} ${theme === value ? styles.itemChecked : ""}`}
                onClick={() => setTheme(value)}
              >
                <span className={styles.itemIcon} aria-hidden="true">
                  <Icon />
                </span>
                <span className={styles.itemLabel}>{label}</span>
                {theme === value && <CheckDot />}
              </button>
            ))}

            <div className={styles.separator} role="separator" />

            <p className={styles.groupLabel} aria-hidden="true">
              Доступность
            </p>
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={contrast === "high"}
              className={`${styles.item} ${contrast === "high" ? styles.itemChecked : ""}`}
              onClick={() =>
                setContrast(contrast === "high" ? "normal" : "high")
              }
            >
              <span className={styles.itemIcon} aria-hidden="true">
                <ContrastIcon />
              </span>
              <span className={styles.itemLabel}>Высокий контраст</span>
              <span
                className={`${styles.switch} ${
                  contrast === "high" ? styles.switchOn : ""
                }`}
                aria-hidden="true"
              >
                <span className={styles.switchThumb} />
              </span>
            </button>
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={font === "large"}
              className={`${styles.item} ${font === "large" ? styles.itemChecked : ""}`}
              onClick={() => setFont(font === "large" ? "normal" : "large")}
            >
              <span className={styles.itemIcon} aria-hidden="true">
                <TextSizeIcon />
              </span>
              <span className={styles.itemLabel}>Крупный текст</span>
              <span
                className={`${styles.switch} ${
                  font === "large" ? styles.switchOn : ""
                }`}
                aria-hidden="true"
              >
                <span className={styles.switchThumb} />
              </span>
            </button>
          </div>,
          document.body,
        )}
    </>
  );
};

export default ThemeToggle;
