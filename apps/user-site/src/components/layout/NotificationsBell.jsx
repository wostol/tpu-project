import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { apiRequest } from "../../auth/apiClient";
import { error as logError } from "../../lib/logger";

/**
 * NotificationsBell — колокол уведомлений в шапке (Р3/F-132 + аудит §3).
 *
 * Спека аудита:
 *   • иконка-колокол + счётчик непрочитанных (скрывается при нуле, как у
 *     корзины);
 *   • клик — dropdown-панель ~360px (на мобиле ≤768px — полноширинная
 *     панель ПОД ШАПКОЙ, класс notifications-panel--mobile):
 *     последние 7 уведомлений с иконкой типа, текстом, временем и точкой
 *     непрочитанности;
 *   • каждая строка ведёт по deep-link (routeForNotification ниже):
 *     event/team → /event/{id}, order → /profile/orders/{id},
 *     achievement → /profile?tab=achievements, остальное → /profile;
 *   • внизу — «Прочитать все» (страницы уведомлений нет);
 *   • пустое состояние — «Пока тихо»;
 *   • Esc закрывает, фокус переносится на первую строку; клик мимо и
 *     смена маршрута тоже закрывают панель.
 *
 * Бейдж (баг-репорт): «Прочитать все» и прочтение одного уведомления
 * гасят счётчик ОПТИМИСТИЧНО — локальное состояние меняется сразу,
 * серверный запрос летит следом и не блокирует UI. Актуальность:
 * загрузка на маунте + при открытии + опрос каждые 60с, ПОКА ПАНЕЛЬ
 * ЗАКРЫТА (открытую обновляет открытие и действия пользователя) +
 * обновление при возврате фокуса на окно (visibilitychange/focus).
 *
 * Прочтение при наведении: непрочитанная строка, на которой курсор
 * задержался дольше 700 мс, отмечается прочитанной оптимистично — точка
 * гаснет, счётчик уменьшается. Короткие «пролёты» курсора по списку
 * ничего не помечают; уход курсора раньше таймера — отменяет пометку.
 * Намеренно НЕ по фокусу: при открытии панели фокус программно ставится
 * на первую строку, и она помечалась бы прочитанной без действия
 * пользователя. Клик по строке работает как раньше: пометить (если ещё
 * не успело наведение) и перейти по диплинку.
 */

const PANEL_ITEMS = 7;
const POLL_MS = 60_000;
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

/* ─── Диплинки: резолвер маршрута по форме уведомления ────────────────────
 * Объект уведомления (GET /api/notifications):
 *   { id, userId, title, message, isRead, readAt, type, linkType, linkId,
 *     dedupeKey, createdAt }
 *   • linkType: "order" | "event" | "team" | "achievement" | null
 *   • linkId: число — для event/team это id МЕРОПРИЯТИЯ (заявки в команду
 *     рассматриваются на странице события), для order — id заказа;
 *   • type: информационный стиль (event_registration, team_request,
 *     order_status, points_earned, success, info…).
 * Задел на будущее (объект может обрасти полями): учитываем также
 * entityType/entityId, data.eventId и готовый link.
 *
 * Правила (баг-репорт «одобрение заявки ведёт в профиль»):
 *   event/team → /event/{id} — страница МЕРОПРИЯТИЯ; без id → /events;
 *   order → /profile/orders/{id}; без id → /profile?tab=orders;
 *   achievement → /profile?tab=achievements;
 *   points/level/profile → /profile;
 *   прочее (нет диплинка и типа) → /profile (страницы /notifications
 *   в приложении нет — это осознанный фолбэк).
 */
const linkIdOf = (n) =>
  n.linkId ?? n.entityId ?? n.data?.eventId ?? n.data?.orderId ?? null;

const linkTypeOf = (n) => n.linkType ?? n.entityType ?? null;

export const routeForNotification = (n) => {
  if (!n) return "/profile";
  // Готовый внутренний путь (задел на будущее) — доверяем как есть.
  if (
    typeof n.link === "string" &&
    n.link.startsWith("/") &&
    !n.link.startsWith("//")
  ) {
    return n.link;
  }
  const id = linkIdOf(n);
  switch (linkTypeOf(n)) {
    case "event":
    case "team":
      // Заявка в команду живёт на СТРАНИЦЕ МЕРОПРИЯТИЯ (там капитан
      // одобряет/отклоняет). linkId — id мероприятия, НЕ команды.
      return id != null ? `/event/${id}` : "/events";
    case "order":
      return id != null ? `/profile/orders/${id}` : "/profile?tab=orders";
    case "achievement":
      return "/profile?tab=achievements";
    case "profile":
    case "points":
    case "shop":
      return "/profile";
    default:
      break;
  }
  // Нет linkType — классифицируем по type/заголовку (сида-фолбэк).
  const text = `${n.type ?? ""} ${n.title ?? ""}`.toLowerCase();
  if (/заявк|команд/.test(text)) return id != null ? `/event/${id}` : "/events";
  if (/меропри|событ|регистрац/.test(text)) {
    return id != null ? `/event/${id}` : "/events";
  }
  if (/заказ/.test(text)) return "/profile?tab=orders";
  if (/достиж/.test(text)) return "/profile?tab=achievements";
  // Баллы/уровни/прочее — в профиль (история баллов и заказы там).
  return "/profile";
};

/* ─── Иконки типов: заказ / событие / уровень / достижение / команда ──── */
const TypeIcon = ({ kind }) => {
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

const kindFor = (n) => {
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

/* Оттенки типов уведомлений — только канонические токены (DESIGN.md §12):
   инлайн-hex в JSX запрещён (А16). Производные — через var() из tokens.css. */
const KIND_TINT = {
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
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const btnRef = useRef(null);
  const panelRef = useRef(null);
  // Таймеры «наведение = прочитано» по id уведомления.
  const hoverTimersRef = useRef(new Map());
  // «Последний» markOneRead для отложенных таймеров наведения — присваивается
  // ниже, после объявления markOneRead (паттерн latest-ref).
  const markOneReadRef = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const isMobile = useIsMobile();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest(`/notifications?limit=${PANEL_ITEMS}`, {
        method: "GET",
      });
      const list = Array.isArray(data) ? data : [];
      setItems(list);
      setUnread(list.filter((n) => !n.isRead).length);
    } catch (e) {
      logError("Не удалось загрузить уведомления:", e?.message);
      setError("Не удалось загрузить уведомления");
    } finally {
      setLoading(false);
    }
  }, []);

  // Первый заход — тихо тянем счётчик (панель ещё закрыта).
  useEffect(() => {
    load();
  }, [load]);

  // Бейдж всегда актуален (ревизия): опрос каждые 60с, ПОКА ПАНЕЛЬ
  // ЗАКРЫТА — открытую обновляют открытие и действия пользователя
  // (оптимистичные пометки); лишние запросы при открытом списке не нужны.
  // Плюс обновление при возврате фокуса на окно (вкладка снова видна).
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const tick = () => {
      if (document.visibilityState === "visible" && !open) load();
    };
    const onFocus = () => {
      if (!open) load();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible" && !open) load();
    };
    const timer = setInterval(tick, POLL_MS);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [load, open]);

  // Смена маршрута закрывает панель: диплинк мог открыться не отсюда
  // (например, кнопка «назад»), а висящая поверх страницы панель — ошибка.
  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  /* ── Прочтение при наведении (700 мс) ─────────────────────────────
   * Отменяем таймер при уходе курсора/фокуса, чистим все при закрытии
   * панели и размонтировании — «успел уйти» не считается прочитанным. */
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

  // Размонтирование — таймеры не должны «дострелить» после ухода.
  useEffect(() => cancelAllHoverReads, [cancelAllHoverReads]);

  // Закрытая панель — никаких отложенных пометок.
  useEffect(() => {
    if (!open) cancelAllHoverReads();
  }, [open, cancelAllHoverReads]);

  const scheduleHoverRead = useCallback((n) => {
    if (!n || n.isRead) return;
    if (hoverTimersRef.current.has(n.id)) return;
    const t = setTimeout(() => {
      hoverTimersRef.current.delete(n.id);
      markOneReadRef.current?.(n.id);
    }, HOVER_READ_MS);
    hoverTimersRef.current.set(n.id, t);
  }, []);

  // Клик мимо панели / Escape — закрыть. Аудит: Esc возвращает фокус на
  // колокол; при открытии фокус переносится на первую строку списка.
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

  // Фокус на первую строку (аудит §3: «фокус-ловушка не нужна, но фокус
  // на первой строке — да»). Ждём загрузки: пустой список не фокусируем.
  useEffect(() => {
    if (!open || loading || error) return undefined;
    const t = setTimeout(() => {
      panelRef.current
        ?.querySelector(".notifications-panel__item")
        ?.focus({ preventScroll: true });
    }, 0);
    return () => clearTimeout(t);
  }, [open, loading, error, items.length]);

  const toggle = () => {
    setOpen((prev) => {
      const next = !prev;
      if (next) load(); // свежие данные на каждое открытие
      return next;
    });
  };

  /* Оптимистично (баг-репорт «бейдж гаснет не сразу»): локальное
     состояние меняется СРАЗУ, серверный запрос летит следом и не
     блокирует UI. При сбое — тихий лог и ресинк списком. */
  const markAllRead = () => {
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnread(0);
    apiRequest("/notifications/read-all", { method: "PUT" }).catch((e) => {
      logError("Не отметить уведомления:", e?.message);
      load(); // сервер не согласен — возвращаем фактическое состояние
    });
  };

  const markOneRead = (id) => {
    const target = items.find((n) => n.id === id);
    if (!target || target.isRead) return; // уже прочитано — не трогаем
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    );
    setUnread((prev) => Math.max(0, prev - 1));
    apiRequest(`/notifications/${id}/read`, { method: "PUT" }).catch((e) => {
      logError("Не отметить уведомление:", e?.message);
    });
  };

  // scheduleHoverRead работает через latest-ref: прямая зависимость от
  // markOneRead пересоздавала бы useCallback на каждую загрузку списка.
  markOneReadRef.current = markOneRead;

  const openItem = (n) => {
    if (!n.isRead) markOneRead(n.id);
    // Резолвер всегда возвращает маршрут: event/team → страница
    // мероприятия, заказ → карточка заказа, остальное — профиль.
    setOpen(false);
    navigate(routeForNotification(n));
  };

  /* Позиция панели: на десктопе — под кнопкой (JS-инлайн), на мобиле —
     полноширинная панель под шапкой (класс notifications-panel--mobile,
     позицию задаёт CSS), инлайн-позиция не задаётся. */
  const rect = !isMobile ? btnRef.current?.getBoundingClientRect() : null;
  const panelStyle = rect
    ? {
        top: rect.bottom + 10,
        left: Math.max(12, Math.min(rect.left, window.innerWidth - 372)),
      }
    : undefined;

  return (
    <>
      <button
        type="button"
        ref={btnRef}
        data-pill=""
        data-tip="Уведомления"
        className={`pill notifications-bell${open ? " is-open" : ""}`}
        onClick={toggle}
        aria-label={`Уведомления${unread > 0 ? ` (${unread} непрочитанных)` : ""}`}
        aria-expanded={open}
        aria-haspopup="true"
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
          {unread > 0 && (
            <span className="pill__badge">{unread > 99 ? "99+" : unread}</span>
          )}
        </span>
        {showLabel && <span className="pill__label">Уведомления</span>}
      </button>

      {open &&
        createPortal(
          <div
            className={`notifications-panel${isMobile ? " notifications-panel--mobile" : ""}`}
            ref={panelRef}
            style={panelStyle}
            role="dialog"
            aria-label="Уведомления"
          >
            <div className="notifications-panel__head">
              <span className="notifications-panel__title">Уведомления</span>
            </div>

            <div className="notifications-panel__list">
              {loading ? (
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

            {/* Футер (аудит): «Прочитать все» — внизу панели. Страницы
                уведомлений нет, поэтому пункта «Все уведомления» нет. */}
            {unread > 0 && (
              <div className="notifications-panel__footer">
                <button
                  type="button"
                  className="notifications-panel__read-all"
                  onClick={markAllRead}
                >
                  Прочитать все
                </button>
              </div>
            )}
          </div>,
          document.body,
        )}
    </>
  );
};

export default NotificationsBell;
