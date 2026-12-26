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
 * Toast — единый глобальный тост дизайн-системы (DESIGN.md v2/v3 §6).
 *
 * Модуль объединяет два API, которые раньше жили в дереве параллельно
 * и рассинхронизировались (SyntaxError «no export named ToastProvider»
 * возникал именно из-за этого):
 *
 *  1. Провайдер (App.jsx, страницы на хуках):
 *       import { ToastProvider, useToast } from "../components/ui/Toast";
 *       <ToastProvider>…</ToastProvider>        // один, над Routes
 *       const toast = useToast();
 *       toast.product("Добавлено в корзину", {
 *         description: "Футболка · M",
 *         link: { to: "/cart", label: "перейти в корзину" },
 *       });
 *     Намерения (intent) дают действию иконку, тон и длительность:
 *       product / event / points / success / info / warning / error.
 *
 *  2. Модульные функции (CartPage, редизайн корзины):
 *       import { showToast, dismissToast } from "../components/ui/Toast";
 *       showToast({ tone: "danger", title: "Позиция удалена",
 *                   message: rowTitle(row),
 *                   actionLabel: "Вернуть", onAction: restoreItem });
 *
 *  Оба входа пишут в ОДИН модульный стор; рендерит его ровно один
 *  <ToastProvider> (портал в body, вне #root). Вызов showToast до
 *  монтирования провайдера не теряется: тост встаёт в очередь и
 *  показывается, когда провайдер появится.
 *
 * Канон §6 (как в редизайне корзины): один тост на экране, очередь до 3
 * (старейшее за пределами очереди отбрасывается — «Вернуть» всегда
 * относится к последнему действию), bottom centre pill: фон
 * --surface-raised, кольцо 0.5px --line-strong, --elevation-menu,
 * padding 10/14; иконка тона в круге 24px (пары tint/ink §2.3);
 * действие и ссылка — ghost с подчёркиванием --brand-ink, НЕ solid;
 * авто-dismiss 4.5–8s (undo-тосты CartPage — 5s); countdown 2px
 * --ink-6 linear (linear разрешён только progress, §5); пауза на
 * hover/focus (JS-таймер и CSS-анимация стоят на одних событиях);
 * role="status" aria-live="polite" (danger → role="alert", assertive),
 * фокус не перетягивает; reduced-motion — crossfade, countdown статичен.
 *
 * Портал помечен data-overlay-root — Dialog (§6) не гасит тосты через
 * inert фона, поэтому «Заказ оформлен» виден поверх подтверждения и
 * после ухода с /cart (провайдер стоит над Routes и не размонтируется).
 *
 * Нюанс: ссылка (link) рендерится через Link react-router — провайдер
 * должен стоять внутри <Router> (в App.jsx он внутри, это выполнено).
 */

const DEFAULT_DURATION = 5000; /* showToast: §6 — 5s, чтобы успеть «Вернуть» */
const MAX_QUEUE = 3;
const EXIT_MS = 180; /* = --dur-toast-out */

/* ── Модульный стор (singleton): один на всё приложение ─────────────── */

let seq = 0;
let current = null;
let queue = [];
let phase = "idle"; /* idle | showing | closing */
let closingTimer = null;
let viewportCount = 0; /* смонтированные <ToastViewport> (норма: 1) */
const listeners = new Set();

const emit = () => {
  listeners.forEach((listener) => listener({ current, phase }));
};

const playNext = () => {
  if (phase !== "idle") return;
  if (queue.length === 0) {
    current = null;
    emit();
    return;
  }
  current = queue.shift();
  phase = "showing";
  emit();
};

/* Завершение выхода живёт в модуле, а не в эффекте компонента: даже
   если провайдер размонтируется посреди closing (HMR, тесты), машина
   состояний не зависает и очередь доиграется после повторного монтажа. */
const completeClosing = () => {
  closingTimer = null;
  phase = "idle";
  current = null;
  playNext();
};

const enqueue = (toast) => {
  if (phase === "idle") {
    current = toast;
    phase = "showing";
    emit();
    return toast.id;
  }
  queue.push(toast);
  if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
  emit();
  return toast.id;
};

const devWarn = (message) => {
  if (import.meta.env?.DEV && typeof console !== "undefined") {
    console.warn(`[Toast] ${message}`);
  }
};

/* ── Тоны, намерения, иконки ────────────────────────────────────────── */
/* Внутренний канонический тон — success | info | warning | danger;
   «error» внешних API маппится в danger (токены §2.3 — --danger-*). */

const TONE_BY_LEGACY = {
  error: "danger",
  danger: "danger",
  success: "success",
  info: "info",
  warning: "warning",
};

const INTENT_CONFIG = {
  product: { variant: "success", icon: "bag", duration: 5000 },
  event: { variant: "info", icon: "calendar", duration: 6000 },
  points: { variant: "success", icon: "coin", duration: 5000 },
  success: { variant: "success", icon: "check", duration: 4500 },
  info: { variant: "info", icon: "info", duration: 5000 },
  warning: { variant: "warning", icon: "warning", duration: 6000 },
  error: { variant: "danger", icon: "alert", duration: 8000 },
};

/* showToast: CartPage передаёт tone, а не intent — иконка по тону. */
const ICON_BY_TONE = {
  success: "check",
  info: "info",
  warning: "warning",
  danger: "alert",
};

/* ── Публичный модульный API (CartPage) ─────────────────────────────── */

/**
 * Показать тост. Пока один показывается, новые встают в очередь (≤3).
 * Возвращает id, которым тост можно снять вручную (dismissToast).
 */
export function showToast({
  tone = "info",
  title,
  message = null,
  actionLabel = null,
  onAction = null,
  link = null,
  duration = DEFAULT_DURATION,
} = {}) {
  if (viewportCount === 0) {
    devWarn(
      "showToast вызван до монтирования <ToastProvider> — тост встал в очередь и покажется после монтажа провайдера.",
    );
  }
  const variant = TONE_BY_LEGACY[tone] ?? "info";
  return enqueue({
    id: ++seq,
    variant,
    icon: ICON_BY_TONE[variant] ?? "info",
    title,
    description: message,
    action: actionLabel ? { label: actionLabel, onClick: onAction } : null,
    // link: { to, label } — кликабельный переход (rendered as <Link>).
    // Используется live-уведомлениями (notificationsStore): тост о новой
    // записи ведёт в сущность (диплинк routeForNotification).
    link,
    duration,
  });
}

/** Закрыть текущий тост (или убрать конкретный id из очереди). */
export function dismissToast(id = null) {
  if (id != null && (!current || current.id !== id)) {
    queue = queue.filter((t) => t.id !== id);
    emit();
    return;
  }
  if (phase === "showing") {
    phase = "closing";
    emit();
    clearTimeout(closingTimer);
    closingTimer = setTimeout(completeClosing, EXIT_MS);
  }
}

/** Снять всё: текущий закрывается анимацией, очередь очищается. */
export function dismissAllToasts() {
  queue = [];
  if (phase === "showing") {
    phase = "closing";
    emit();
    clearTimeout(closingTimer);
    closingTimer = setTimeout(completeClosing, EXIT_MS);
  } else if (phase === "idle") {
    current = null;
    emit();
  }
}

/* ── Общий вход useToast: intent-конфиг + оверрайды ─────────────────── */

const pushToast = ({
  intent = "success",
  variant,
  title,
  description = null,
  action = null,
  link = null,
  duration,
} = {}) => {
  if (viewportCount === 0) {
    devWarn(
      "тост поставлен в очередь до монтирования <ToastProvider> — покажется после монтажа провайдера.",
    );
  }
  const config = INTENT_CONFIG[intent] ?? INTENT_CONFIG.success;
  const resolvedVariant =
    TONE_BY_LEGACY[variant ?? config.variant] ?? config.variant;
  return enqueue({
    id: ++seq,
    variant: resolvedVariant,
    icon: config.icon,
    title,
    description,
    action,
    link,
    duration: duration ?? config.duration,
  });
};

/* ── Иконки: один stroke 2.2, decorative (aria-hidden) ──────────────── */

const Icon = ({ name }) => {
  const common = {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2.2,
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
          <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
          <path d="M4 10.5h16M8.5 3.5v3M15.5 3.5v3" />
        </svg>
      );
    case "coin":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.2" />
          <path d="M9.4 9.6h5.2M9.4 14.4h5.2" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <polyline points="20 6 9 17 4 12" />
        </svg>
      );
    case "alert":
      return (
        <svg {...common}>
          <path d="M12 4.5 20.4 19H3.6L12 4.5Z" />
          <path d="M12 10v4M12 16.8h.01" />
        </svg>
      );
    case "warning":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.4" />
          <path d="M12 7.8v5M12 16.3h.01" />
        </svg>
      );
    default:
      /* info */ return (
        <svg {...common}>
          <path d="M12 11v6M12 7.5h.01" />
        </svg>
      );
  }
};

/* ── Один тост ──────────────────────────────────────────────────────── */

const TONE_CLASS = {
  success: styles.toneSuccess,
  danger: styles.toneDanger,
  warning: styles.toneWarning,
  info: styles.toneInfo,
};

const ToastView = ({ toast, closing, onDismiss }) => {
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(toast.duration);

  const dismiss = useCallback(() => {
    onDismiss(toast.id);
  }, [onDismiss, toast.id]);

  /* Авто-dismiss с паузой на hover/focus: remaining уменьшается на
     время, которое тост уже стоял до паузы (JS-таймер и CSS-countdown
     стоят на одних и тех же событиях — рассинхрона нет). */
  useEffect(() => {
    if (closing || paused) return undefined;
    const startedAt = Date.now();
    const timer = setTimeout(dismiss, remainingRef.current);
    return () => {
      clearTimeout(timer);
      remainingRef.current -= Date.now() - startedAt;
    };
  }, [closing, paused, dismiss]);

  const runAction = () => {
    toast.action?.onClick?.();
    dismiss();
  };

  return (
    <div
      className={`${styles.toast}${closing ? ` ${styles.toastClosing}` : ""}`}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <span
        className={`${styles.iconWrap} ${TONE_CLASS[toast.variant] ?? styles.toneInfo}`}
        aria-hidden="true"
      >
        <Icon name={toast.icon} />
      </span>
      <span className={styles.content}>
        <span className={styles.title}>{toast.title}</span>
        {toast.description && (
          <span className={styles.message}>{toast.description}</span>
        )}
      </span>
      {toast.action && (
        <button type="button" className={styles.action} onClick={runAction}>
          {toast.action.label}
        </button>
      )}
      {toast.link && (
        <Link to={toast.link.to} className={styles.link} onClick={dismiss}>
          {toast.link.label}
        </Link>
      )}
      <button
        type="button"
        className={styles.close}
        onClick={dismiss}
        aria-label="Закрыть уведомление"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      {/* Countdown — декоративный дубликат JS-таймера (§5: linear
          разрешён только progress); пауза через animation-play-state. */}
      <span
        className={`${styles.progress}${paused ? ` ${styles.progressPaused}` : ""}`}
        style={{ animationDuration: `${toast.duration}ms` }}
        aria-hidden="true"
      />
    </div>
  );
};

/* ── Viewport: один портал в body на всё приложение ─────────────────── */
/* data-overlay-root — Dialog (§6) не гасит тосты через inert фона.
   Регион постоянен (live region): содержимое меняется внутри него,
   а не появляется новым контейнером — скринридеры анонсируют смену. */

const ToastViewport = () => {
  const [snap, setSnap] = useState({ current, phase });

  useEffect(() => {
    viewportCount += 1;
    if (viewportCount > 1) {
      devWarn(
        "смонтировано больше одного <ToastProvider> — тосты задвоятся. Провайдер должен быть один, над Routes.",
      );
    }
    const listener = (s) => setSnap({ current: s.current, phase: s.phase });
    listeners.add(listener);
    /* Провайдер мог появиться после showToast — досинхронизируемся. */
    setSnap({ current, phase });
    return () => {
      viewportCount -= 1;
      listeners.delete(listener);
    };
  }, []);

  if (typeof document === "undefined") return null;

  const isDanger = snap.current?.variant === "danger";
  return createPortal(
    <div
      className={styles.region}
      data-overlay-root=""
      role={isDanger ? "alert" : "status"}
      aria-live={isDanger ? "assertive" : "polite"}
    >
      {snap.current && (
        <ToastView
          key={snap.current.id}
          toast={snap.current}
          closing={snap.phase === "closing"}
          onDismiss={dismissToast}
        />
      )}
    </div>,
    document.body,
  );
};

/* ── Провайдер ──────────────────────────────────────────────────────── */

const ToastContext = createContext(null);

export const ToastProvider = ({ children }) => {
  /* Модульные функции стабильны — api можно не пересобирать. */
  const api = useMemo(
    () => ({
      push: pushToast,
      dismiss: dismissToast,
      dismissAll: dismissAllToasts,
      success: (title, options = {}) =>
        pushToast({ ...options, intent: "success", title }),
      info: (title, options = {}) =>
        pushToast({ ...options, intent: "info", title }),
      warning: (title, options = {}) =>
        pushToast({ ...options, intent: "warning", title }),
      error: (title, options = {}) =>
        pushToast({ ...options, intent: "error", title }),
      product: (title, options = {}) =>
        pushToast({ ...options, intent: "product", title }),
      event: (title, options = {}) =>
        pushToast({ ...options, intent: "event", title }),
      points: (title, options = {}) =>
        pushToast({ ...options, intent: "points", title }),
    }),
    [],
  );

  /* Отладочный доступ в dev-режиме (e2e/визуальная проверка тостов). */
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
      <ToastViewport />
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
