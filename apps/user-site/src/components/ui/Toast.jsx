import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import styles from "./Toast.module.css";

/**
 * Глобальные тосты (DESIGN.md §6: один тост, bottom centre, tinted pill,
 * aria-live, авто-dismiss 3–5 с, не перетягивает фокус).
 *
 * Зачем: раньше toast-контейнер жил внутри каждой страницы (Shop, Cart) и
 * его приходилось копировать. Теперь один провайдер над приложении —
 * любое действие (товар, запись на мероприятие, баллы, ошибка) вызывает
 * useToast(), а портал сам рендерится в document.body.
 *
 * Намерения (intent) дают действию правильную иконку и тон:
 *   product — товар в корзину        event — запись на мероприятие
 *   points  — начисление/списание    success / info / warning / error
 *
 * Пример:
 *   const toast = useToast();
 *   toast.product("Добавлено в корзину", {
 *     description: "Футболка · M",
 *     action: { label: "В корзину", onClick: () => navigate("/cart") },
 *   });
 */

const ToastContext = createContext(null);

const DEFAULT_DURATION = {
  success: 4500,
  info: 5000,
  warning: 6000,
  error: 8000,
};

const INTENT_CONFIG = {
  product: { variant: "success", icon: "bag", duration: 5000 },
  event: { variant: "info", icon: "calendar", duration: 6000 },
  points: { variant: "success", icon: "coin", duration: 5000 },
  success: { variant: "success", icon: "check", duration: 4500 },
  info: { variant: "info", icon: "info", duration: 5000 },
  warning: { variant: "warning", icon: "warning", duration: 6000 },
  error: { variant: "error", icon: "alert", duration: 8000 },
};

const MAX_QUEUE = 4;

/* ── Иконки: один stroke 1.7, decorative (aria-hidden) ─────────────── */

const Icon = ({ name }) => {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
    focusable: false,
  };
  switch (name) {
    case "bag":
      return (
        <svg {...common}>
          <path d="M5.5 8.5h13l-1 11h-11l-1-11Z" />
          <path d="M9 9V6.8a3 3 0 0 1 6 0V9" />
        </svg>
      );
    case "calendar":
      return (
        <svg {...common}>
          <rect x="3.8" y="5.2" width="16.4" height="15" rx="2" />
          <path d="M3.8 10h16.4M8.2 3.4v3.6M15.8 3.4v3.6" />
          <path d="M8.4 14.2h2.2M13.4 14.2h2.2M8.4 17.2h2.2" />
        </svg>
      );
    case "coin":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.4" />
          <path d="M9.2 9.4h5.6M9.2 12h5.6M12 7.6v8.8" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        </svg>
      );
    case "alert":
      return (
        <svg {...common}>
          <path d="M12 3.6 21 20H3L12 3.6Z" />
          <path d="M12 9.4v4.4M12 16.9h.01" />
        </svg>
      );
    case "warning":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.6" />
          <path d="M12 7.6v5.2M12 16.4h.01" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.6" />
          <path d="M12 10.8v5.4M12 7.6h.01" />
        </svg>
      );
  }
};

/* ── Один тост ─────────────────────────────────────────────────────── */

const ToastItem = ({ item, onClose }) => {
  const [exiting, setExiting] = useState(false);
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(item.duration);
  const startedAtRef = useRef(0);
  const closedRef = useRef(false);

  const dismiss = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    setExiting(true);
    window.setTimeout(() => onClose(item.id), 180);
  }, [item.id, onClose]);

  // Сброс таймера при появлении нового элемента очереди.
  useEffect(() => {
    remainingRef.current = item.duration;
    closedRef.current = false;
  }, [item.id, item.duration]);

  // Автоскрытие с паузой при наведении/фокусе.
  useEffect(() => {
    if (paused) return undefined;
    const delay = Math.max(0, remainingRef.current);
    startedAtRef.current = Date.now();
    const timer = window.setTimeout(dismiss, delay);
    return () => {
      window.clearTimeout(timer);
      if (!closedRef.current) {
        remainingRef.current = Math.max(
          0,
          delay - (Date.now() - startedAtRef.current),
        );
      }
    };
  }, [paused, dismiss]);

  const role = item.variant === "error" ? "alert" : "status";
  const ariaLive = item.variant === "error" ? "assertive" : "polite";

  return (
    <div
      role={role}
      aria-live={ariaLive}
      className={[
        styles.toast,
        styles[`toast-${item.variant}`] ?? "",
        exiting ? styles.toastExiting : "",
        paused ? styles.toastPaused : "",
      ]
        .filter(Boolean)
        .join(" ")}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span className={styles.icon} aria-hidden="true">
        <Icon name={item.icon} />
      </span>

      <div className={styles.body}>
        <p className={styles.title}>{item.title}</p>
        {item.description && (
          <p className={styles.description}>{item.description}</p>
        )}
        {(item.action || item.link) && (
          <div className={styles.actions}>
            {item.action && (
              <button
                type="button"
                className={styles.action}
                onClick={() => {
                  item.action.onClick?.();
                  dismiss();
                }}
              >
                {item.action.label}
              </button>
            )}
            {item.link && (
              <Link
                to={item.link.to}
                className={styles.link}
                onClick={dismiss}
              >
                {item.link.label}
              </Link>
            )}
          </div>
        )}
      </div>

      <button
        type="button"
        className={styles.close}
        onClick={dismiss}
        aria-label="Закрыть уведомление"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="m6 6 12 12M18 6 6 18" />
        </svg>
      </button>

      <span
        className={styles.progress}
        style={{ "--toast-duration": `${item.duration}ms` }}
        aria-hidden="true"
      />
    </div>
  );
};

/* ── Провайдер ─────────────────────────────────────────────────────── */

export const ToastProvider = ({ children }) => {
  const [queue, setQueue] = useState([]);
  const idRef = useRef(0);

  const remove = useCallback((id) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (options = {}) => {
      const intent = options.intent ?? "success";
      const config = INTENT_CONFIG[intent] ?? INTENT_CONFIG.success;
      const variant = options.variant ?? config.variant;
      const id = ++idRef.current;
      const item = {
        id,
        intent,
        variant,
        icon: config.icon,
        title: options.title ?? "",
        description: options.description ?? "",
        action: options.action ?? null,
        link: options.link ?? null,
        duration: options.duration ?? config.duration,
      };
      setQueue((prev) => [...prev.slice(-(MAX_QUEUE - 1)), item]);
      return id;
    },
    [],
  );

  const dismiss = useCallback((id) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const dismissAll = useCallback(() => setQueue([]), []);

  const api = useMemo(
    () => ({
      push,
      dismiss,
      dismissAll,
      success: (title, options = {}) =>
        push({ ...options, intent: "success", title }),
      info: (title, options = {}) => push({ ...options, intent: "info", title }),
      warning: (title, options = {}) =>
        push({ ...options, intent: "warning", title }),
      error: (title, options = {}) => push({ ...options, intent: "error", title }),
      product: (title, options = {}) =>
        push({ ...options, intent: "product", title }),
      event: (title, options = {}) => push({ ...options, intent: "event", title }),
      points: (title, options = {}) => push({ ...options, intent: "points", title }),
    }),
    [push, dismiss, dismissAll],
  );

  const current = queue[0] ?? null;

  // Отладочный доступ в dev-режиме (e2e/визуальная проверка тостов).
  useEffect(() => {
    if (import.meta.env?.DEV && typeof window !== "undefined") {
      window.__tpuToast = api;
      return () => {
        delete window.__tpuToast;
      };
    }
    return undefined;
  }, [api]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div className={styles.viewport}>
          {current && <ToastItem key={current.id} item={current} onClose={remove} />}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
};

export const useToast = () => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used inside <ToastProvider>");
  }
  return ctx;
};

export default ToastProvider;
