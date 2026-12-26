/* NotificationsBell.jsx — колокол уведомлений в шапке (Р3/F-132 + аудит §3).
 *
 * После перехода на notificationsStore компонент — чистая ПРЕЗЕНТАЦИЯ
 * панели: список, бейдж, оптимистичные пометки, hover-прочтение 700 мс,
 * диплинки, «Прочитать все», «Пока тихо», Esc/клик мимо/смена маршрута
 * закрывают, фокус на первую строку. ВСЯ логика поступления данных —
 * первичная загрузка, live-SSE, fallback-опрос 60с, ресинк на фокус —
 * живёт в глобальном сторе (см. src/notifications/notificationsStore.js):
 * один источник правды для колокола, вкладки «Уведомления» и бейджа
 * профиля. Баг «бейдж только после перезагрузки» умер вместе с
 * локальным опросом: после мутаций (checkout/регистрация) страницы
 * дёргают store.refresh(), а записи от ДРУГИХ (админ отметил присутствие,
 * заказ готов) приходят серверным пушем по SSE.
 *
 * Позиционирование панели: useAnchoredPanel (панель «уходила вправо»
 * на разовом left: rect.left — исправлено в предыдущей итерации). */
import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import useAnchoredPanel from "./useAnchoredPanel";
import useNotificationsStore, {
  useNotificationsItems,
  useNotificationsUnread,
  useNotificationsError,
  useNotificationsLoading,
} from "../../notifications/notificationsStore";
// Диплинк-резолвер переехал в чистый модуль (нужен стору для тостов),
// здесь реэкспорт — NotificationsTab продолжaет импортировать его
// из колокольчика.
export { routeForNotification } from "../../notifications/notificationLinks";
import { routeForNotification } from "../../notifications/notificationLinks";

const MOBILE_QUERY = "(max-width: 768px)";
const HOVER_READ_MS = 700;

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

const fmtDate = (iso) => {
  if (!iso) return "";
  return new Date(iso).toLocaleString("ru-RU", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const unreadLabel = (n) => {
  const mod10 = n % 10;
  const mod100 = n % 100;
  const one = mod10 === 1 && mod100 !== 11;
  return `${n} непрочитанн${one ? "ое" : "ых"}`;
};

/* ─── Иконки типов: заказ / событие / уровень / достижение / команда ────
   Экспортируется: переиспользуется центром уведомлений (NotificationsTab). */
export const TypeIcon = ({ kind }) => {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
    focusable: false,
  };
  switch (kind) {
    case "order":
      return (
        <svg {...common}>
          <path d="M6 8h12l1 13H5L6 8Z" />
          <path d="M9 11V6a3 3 0 0 1 6 0v5" />
        </svg>
      );
    case "event":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M8 3v4M16 3v4M3 10h18" />
        </svg>
      );
    case "level":
      return (
        <svg {...common}>
          <path d="M12 2.5 14.9 8.4 21.3 9.3 16.6 13.9 17.8 20.3 12 17.2 6.2 20.3 7.4 13.9 2.7 9.3 9.1 8.4 12 2.5Z" />
        </svg>
      );
    case "achievement":
      return (
        <svg {...common}>
          <circle cx="12" cy="9" r="5.2" />
          <path d="M8.8 13.4 7 21l5-2.6L17 21l-1.8-7.6" />
        </svg>
      );
    case "team":
      return (
        <svg {...common}>
          <circle cx="9" cy="8.5" r="3.4" />
          <path d="M2.8 20c.6-3.4 3.1-5.4 6.2-5.4s5.6 2 6.2 5.4" />
          <path d="M16 5.6a3.4 3.4 0 0 1 0 6.5M17.8 14.9c2.1.7 3.4 2.5 3.8 5.1" />
        </svg>
      );
    case "points":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 7.5v9M14.5 9.4c-.6-.9-1.4-1.3-2.5-1.3-1.4 0-2.4.7-2.4 1.8 0 2.5 5 1.4 5 3.9 0 1.1-1 1.8-2.6 1.8-1.2 0-2.1-.5-2.7-1.4" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" />
          <path d="M10.3 21a2 2 0 0 0 3.4 0" />
        </svg>
      );
  }
};

/* ─── Определение типа уведомления по полям ────────────────────
   Экспортируется: переиспользуется центром уведомлений (NotificationsTab). */
export const kindFor = (n) => {
  if (n.linkType) return n.linkType;
  const t = String(n.title || "").toLowerCase();
  if (t.includes("уровен")) return "level";
  if (t.includes("заказ")) return "order";
  if (t.includes("балл")) return "points";
  if (t.includes("достиж")) return "achievement";
  if (t.includes("команд") || t.includes("заявк")) return "team";
  if (t.includes("меропри") || t.includes("регистрац")) return "event";
  return "info";
};

/* Оттенки типов — только канонические токены (инлайн-hex в JSX запрещён).
   Экспортируется: переиспользуется центром уведомлений (NotificationsTab). */
export const KIND_TINT = {
  order: "var(--color-info-ink)",
  event: "var(--color-warning-ink)",
  level: "var(--color-brand)",
  achievement: "var(--color-accent-text)",
  team: "var(--color-brand-2)",
  points: "var(--color-accent-text)",
  info: "var(--color-muted)",
};

const NotificationsBell = ({ showLabel = false }) => {
  const [open, setOpen] = useState(false);
  // Данные — из общего стора; refresh и оптимистичные пометки — его экшены.
  const items = useNotificationsItems();
  const unread = useNotificationsUnread();
  const error = useNotificationsError();
  const loading = useNotificationsLoading();
  const store = useNotificationsStore.getState;
  const btnRef = useRef(null);
  const panelRef = useRef(null);
  const hoverTimersRef = useRef(new Map());
  const markOneReadRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();

  const panelStyle = useAnchoredPanel({
    open,
    enabled: !isMobile,
    anchorRef: btnRef,
    panelRef,
  });

  // Смена маршрута закрывает панель.
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  /* ── Прочтение при наведении (700 мс) ───────────────────────────── */
  const cancelHoverRead = useCallback((id) => {
    const timers = hoverTimersRef.current;
    const t = timers.get(id);
    if (t) {
      clearTimeout(t);
      timers.delete(id);
    }
  }, []);

  const cancelAllHoverReads = useCallback(() => {
    hoverTimersRef.current.forEach((t) => clearTimeout(t));
    hoverTimersRef.current.clear();
  }, []);

  useEffect(() => cancelAllHoverReads, [cancelAllHoverReads]);

  useEffect(() => {
    if (!open) cancelAllHoverReads();
  }, [open, cancelAllHoverReads]);

  const scheduleHoverRead = useCallback((n) => {
    if (!n || n.isRead) return;
    if (hoverTimersRef.current.has(n.id)) return;
    const t = setTimeout(() => {
      hoverTimersRef.current.delete(n.id);
      markOneReadRef.current?.(n);
    }, HOVER_READ_MS);
    hoverTimersRef.current.set(n.id, t);
  }, []);

  // Клик мимо / Escape — закрыть; Esc возвращает фокус на колокол.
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
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  // Фокус на первую строку; повторные загрузки не выдёргивают фокус,
  // если пользователь уже работает внутри списка.
  useEffect(() => {
    if (!open || error) return undefined;
    const t = setTimeout(() => {
      const panel = panelRef.current;
      if (!panel || panel.contains(document.activeElement)) return;
      panel
        .querySelector(".notifications-panel__item")
        ?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(t);
  }, [open, error, items.length]);

  // Фокус ушёл из панели и не на колокол — панель закрывается.
  const onPanelFocusOut = (e) => {
    const next = e.relatedTarget;
    if (!next) return;
    if (panelRef.current?.contains(next) || btnRef.current?.contains(next))
      return;
    setOpen(false);
  };

  const toggle = () => {
    if (!open) store().refresh(); // свежие данные на каждое открытие
    setOpen(!open);
  };

  /* Оптимистичные операции — в общем сторе: прочитал здесь — бейдж
     профиля и вкладка «Уведомления» синхронизированы сразу. */
  const markAllRead = () => store().markAllRead();

  const markOneRead = (n) => store().markOneRead(n);

  markOneReadRef.current = markOneRead;

  const openItem = (n) => {
    if (!n.isRead) markOneRead(n);
    setOpen(false);
    navigate(routeForNotification(n));
  };

  // Футер «Смотреть все» — путь из колокольчика в центр уведомлений
  // (аудит, паттерн 4.2): полная история живёт на вкладке профиля.
  const openCenter = () => {
    setOpen(false);
    navigate("/profile?tab=notifications");
  };

  return (
    <>
      <button
        type="button"
        ref={btnRef}
        data-pill=""
        data-tip="Уведомления"
        className={`pill notifications-bell${open ? " is-open" : ""}`}
        onClick={toggle}
        aria-label={`Уведомления${unread > 0 ? ` (${unreadLabel(unread)})` : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="notifications-panel"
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
            <use href="#icon-bell" />
          </svg>
        </span>
        {unread > 0 && (
          <span className="pill__badge" aria-hidden="true">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
        {showLabel && <span className="pill__label">Уведомления</span>}
      </button>

      {open &&
        createPortal(
          <div
            id="notifications-panel"
            className={`notifications-panel${isMobile ? " notifications-panel--mobile" : ""}`}
            ref={panelRef}
            style={panelStyle}
            role="dialog"
            aria-label="Уведомления"
            onFocusOut={onPanelFocusOut}
          >
            <div className="notifications-panel__head">
              <span className="notifications-panel__title">Уведомления</span>
            </div>
            <div className="notifications-panel__list">
              {loading && items.length === 0 ? (
                <p className="notifications-panel__hint">Загрузка…</p>
              ) : error ? (
                <p className="notifications-panel__hint">{error}</p>
              ) : items.length === 0 ? (
                <div className="notifications-panel__empty">
                  <span className="notifications-panel__empty-title">
                    Пока тихо
                  </span>
                  <span className="notifications-panel__empty-hint">
                    Уведомления появятся после регистраций, заказов и начисления
                    баллов.
                  </span>
                </div>
              ) : (
                items.map((n) => {
                  const kind = kindFor(n);
                  return (
                    <button
                      type="button"
                      key={n.id}
                      className={`notifications-panel__item${n.isRead ? "" : " is-unread"}`}
                      onClick={() => openItem(n)}
                      onMouseEnter={() => scheduleHoverRead(n)}
                      onMouseLeave={() => cancelHoverRead(n.id)}
                      title="Открыть"
                    >
                      {!n.isRead && (
                        <span
                          className="notifications-panel__dot"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className="notifications-panel__kind"
                        style={{ color: KIND_TINT[kind] || KIND_TINT.info }}
                        aria-hidden="true"
                      >
                        <TypeIcon kind={kind} />
                      </span>
                      <span className="notifications-panel__text">
                        <span className="notifications-panel__item-title">
                          {n.title}
                        </span>
                        <span className="notifications-panel__message">
                          {n.message}
                        </span>
                        <span className="notifications-panel__time">
                          {fmtDate(n.createdAt)}
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
            <div className="notifications-panel__footer">
              {unread > 0 ? (
                <button
                  type="button"
                  className="notifications-panel__read-all"
                  onClick={markAllRead}
                >
                  Прочитать все
                </button>
              ) : (
                <span className="notifications-panel__footer-hint">
                  {items.length > 0 ? `${items.length} последних` : ""}
                </span>
              )}
              <button
                type="button"
                className="notifications-panel__view-all"
                onClick={openCenter}
              >
                Смотреть все
                <svg
                  width={14}
                  height={14}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  focusable="false"
                >
                  <path d="M4 12h15M13 6l6 6-6 6" />
                </svg>
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};

export default NotificationsBell;
