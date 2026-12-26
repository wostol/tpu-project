/**
 * notificationsStore — ЕДИНЫЙ источник правды об уведомлениях на фронте.
 *
 * Зачем он нужен (баг «бейдж появляется только после перезагрузки»):
 * раньше колокольчик держал СВОЙ локальный список + свой опрос раз в
 * 60с, вкладка «Уведомления» — свой, бейдж профиля — третий, и после
 * оформления заказа никто из них не обновлялся до фокуса окна/релода.
 * Теперь один стор, три потребителя (колокол, вкладка, бейдж профиля) и
 * ДВА канала поступления данных:
 *
 *  1) SSE (Server-Sent Events) — GET /api/notifications/stream. Сервер
 *     сам проталкивает новую строку в открытое соединение сразу после
 *     коммита (см. NotificationsStreamHub на бэкенде). Это паттерн
 *     «крупных сайтов»: фронт не «спрашивает», а «слушает». События:
 *       ready         — подключение установлено (+ честный unread);
 *       notification  — новая строка (пушим в items/unread/тост);
 *       ping          — keepalive каждые 25с (прокси не рвут соединение).
 *
 *  2) Fallback-опрос 60с — работает только когда SSE не подключён
 *     (бэкенд старой версии без /stream, сеть лагает, сессия умерла).
 *     Плюс ресинк при возврате фокуса/видимости окна — как раньше.
 *
 * Собственная лестница реконнекта 5→15→30→60с вместо нативной
 * EventSource: нативная не отличает «сеть мигнула» от «сессия умерла» и
 * при 401 долбила бы сервер бесконечно. Мы закрываем источник сами и
 * пробуем снова с нарастающим интервалом; focus/visibility форсирует
 * немедленную попытку. Watchdog 90с: если «live», но ни ping, ни события
 * не приходят (промежуточный прокси молча умер) — реконнект.
 *
 * Мутации (markOneRead/markAllRead/removeOne) оптимистичные и общие для
 * колокольчика и вкладки: прочитал во вкладке — бейдж колокола уехал
 * сразу (раньше они жили в разных состояниях и рассинхронизировались).
 *
 * `revision` растёт ТОЛЬКО на живые поступления (SSE-строка). Вкладка
 * «Уведомления» подписана на него и перезагружает первую страницу —
 * новые записи появляются в открытой вкладке без перезагрузки.
 *
 * Жизненный цикл: старт/стоп привязаны к authStore.isAuthenticated и
 * событию auth-logout (сессия умерла → закрываем поток, чистим state).
 */
import { create } from "zustand";
import { apiRequest } from "../auth/apiClient";
import useAuthStore from "../auth/authStore";
import { API_BASE_URL } from "../config";
import { error as logError, log, warn } from "../lib/logger";
import { showToast } from "../components/ui/Toast";
import { routeForNotification } from "./notificationLinks";

const PANEL_ITEMS = 7;

/** Fallback-опрос, пока SSE не подключён (как в колокольчике до live). */
const POLL_MS = 60_000;

/** Лестница реконнекта SSE: 5с → 15с → 30с → дальше 60с. */
const RECONNECT_STEPS_MS = [5_000, 15_000, 30_000, 60_000];

/**
 * Watchdog: сервер пингует каждые 25с; если за 90с не пришло НИЧЕГО
 * (ни ping, ни события), соединение считается мёртвым — реконнект.
 */
const SSE_WATCHDOG_MS = 90_000;
const WATCHDOG_TICK_MS = 15_000;

/** Минимальная пауза между попытками «немедленно» при возврате фокуса. */
const FOCUS_RECONNECT_THROTTLE_MS = 10_000;

const parseRow = (raw) => {
  if (!raw || typeof raw !== "object") return null;
  const id = Number(raw.id);
  if (!Number.isFinite(id)) return null;
  return { ...raw, id };
};

/* ─── Вне стора: таймеры/ссылки live-соединения ───────────────────────── */

let eventSource = null;
let reconnectTimer = null;
let watchdogTimer = null;
let pollTimer = null;
let reconnectAttempt = 0;
let lastMessageAt = 0;
let lastFocusReconnectAt = 0;

const clearTimer = (t) => {
  if (t != null) clearTimeout(t);
  return null;
};

const closeEventSource = () => {
  if (eventSource) {
    // Снимаем листнеры, чтобы нативный onerror после close() не тронул
    // нашу лестницу реконнекта.
    eventSource.onopen = null;
    eventSource.onerror = null;
    eventSource.close();
    eventSource = null;
  }
};

const useNotificationsStore = create((set, get) => ({
  /** Последние уведомления (срез колокольчика, 7 записей). */
  items: [],
  /** Честный бейдж по всей истории (контракт GET /notifications). */
  unread: 0,
  /** idle → connecting → live; polling = SSE недоступен, работаем опросом. */
  status: "idle",
  /** Растёт на каждое живое поступление (SSE). Вкладка по нему релоадит. */
  revision: 0,
  /** Ошибка последнего refresh (для состояния «не удалось загрузить»). */
  error: null,
  /** Идёт ли refresh (панель показывает «Загрузка…» на открытии). */
  loading: false,
  started: false,

  /* ── Pull: список колокольчика + честный unread ────────────────────── */

  refresh: async () => {
    if (get().loading) return; // ресинк уже летит — не дублируем запрос
    set({ loading: true });
    try {
      // Постраничный контракт (аудит профиля, P0): totalUnread — честный
      // бейдж по ВСЕЙ истории. Фолбэк на голый массив — старый бэкенд.
      const data = await apiRequest(
        `/notifications?page=1&limit=${PANEL_ITEMS}`,
        { method: "GET" },
      );
      const list = Array.isArray(data) ? data : (data?.items ?? []);
      const unread = Array.isArray(data)
        ? data.filter((n) => !n.isRead).length
        : Number(data?.totalUnread) || list.filter((n) => !n.isRead).length;
      set({ items: list, unread, error: null });
    } catch (e) {
      logError("Не удалось загрузить уведомления:", e?.message);
      // Первая загрузка важна (панель показывает ошибку); на фоновых
      // ресинках не перегружаем state ошибкой — только лог.
      if (get().items.length === 0)
        set({ error: "Не удалось загрузить уведомления" });
    } finally {
      set({ loading: false });
    }
  },

  /* ── Push: строка пришла из SSE-потока ─────────────────────────────── */

  handleIncoming: (raw) => {
    const row = parseRow(raw);
    if (!row) return;
    const { items, unread } = get();
    // Защита от дублей: ресинк по ready может принести ту же строку, что
    // уже прилетела событием (гонка poll/SSE). Не инкрементим дважды.
    const exists = items.some((n) => n.id === row.id);
    set({
      items: exists ? items : [row, ...items].slice(0, PANEL_ITEMS),
      unread: row.isRead ? unread : exists ? unread : unread + 1,
      revision: get().revision + 1,
    });
    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      showToast({
        tone: row.type === "success" ? "success" : "info",
        title: row.title,
        message: row.message,
        link: { to: routeForNotification(row), label: "Открыть" },
      });
    }
  },

  /* ── Общие оптимистичные мутации (колокол + вкладка + профиль) ───────
   *
   * Принимают СТРОКУ уведомления, а не id: вызовущий (колокол или
   * вкладка) знает isRead из своего списка — иначе запись вне
   * 7-строчного среза колокольчика (стр. 2 вкладки) нельзя было бы
   * пометить: по одному id стор не знает, была ли она непрочитанной. */

  markOneRead: (n) => {
    if (!n || n.isRead) return;
    const id = Number(n.id);
    set((s) => ({
      items: s.items.map((x) =>
        x.id === id ? { ...x, isRead: true } : x,
      ),
      unread: Math.max(0, s.unread - 1),
    }));
    apiRequest(`/notifications/${id}/read`, { method: "PUT" }).catch((e) => {
      logError("Не отметить уведомление:", e?.message);
      get().refresh();
    });
  },

  markAllRead: () => {
    set((s) => ({
      items: s.items.map((n) => ({ ...n, isRead: true })),
      unread: 0,
    }));
    apiRequest("/notifications/read-all", { method: "PUT" }).catch((e) => {
      logError("Не отметить уведомления:", e?.message);
      get().refresh();
    });
  },

  /** Удаление (вкладка): держим стор в согласии с сервером. */
  removeOne: (n) => {
    if (!n) return;
    const id = Number(n.id);
    set((s) => ({
      items: s.items.filter((x) => x.id !== id),
      unread: !n.isRead ? Math.max(0, s.unread - 1) : s.unread,
    }));
    apiRequest(`/notifications/${id}`, { method: "DELETE" }).catch((e) => {
      logError("Не удалить уведомление:", e?.message);
      get().refresh();
    });
  },

  /* ── Жизненный цикл live-канала ────────────────────────────────────── */

  start: () => {
    if (get().started || typeof window === "undefined") return;
    set({ started: true });
    log("[notifications] стор запущен: первичная загрузка + SSE");

    // Первичный pull сразу (не ждём ни SSE, ни первого опроса).
    get().refresh();
    get().openStream();

    // Fallback-опрос: ТОЛЬКО когда SSE не подключён. Пока live — сервер
    // сам скажет, гонять каждый час... минуту сеть не нужно.
    pollTimer = setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState !== "visible"
      ) {
        return; // фоновая вкладка не грузит бэкенд (паттерн «крупных»)
      }
      if (get().status !== "live") get().refresh();
    }, POLL_MS);

    // Ресинк при возврате фокуса/видимости: закрывает и пропущенные
    // события, и «сон» ноутбука (watchdog не тикает в фоне). Плюс при
    // отвалённом SSE — немедленная попытка переподключения.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      get().refresh();
      const { status } = get();
      if (status === "polling") {
        const now = Date.now();
        if (now - lastFocusReconnectAt > FOCUS_RECONNECT_THROTTLE_MS) {
          lastFocusReconnectAt = now;
          get().openStream();
        }
      }
    };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);

    // Watchdog: live без сообщений дольше 90с → соединение мертво.
    watchdogTimer = setInterval(() => {
      const { status } = get();
      if (status !== "live" || lastMessageAt === 0) return;
      if (Date.now() - lastMessageAt > SSE_WATCHDOG_MS) {
        warn("[notifications] SSE молчит >90с — реконнект");
        closeEventSource();
        set({ status: "polling" });
        scheduleReconnect(0);
      }
    }, WATCHDOG_TICK_MS);

    get()._setListenersCleanup(() => {
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    });
  },

  stop: () => {
    closeEventSource();
    reconnectTimer = clearTimer(reconnectTimer);
    pollTimer = clearTimer(pollTimer);
    watchdogTimer = clearTimer(watchdogTimer);
    reconnectAttempt = 0;
    lastMessageAt = 0;
    get()._cleanupListeners?.();
    set({
      items: [],
      unread: 0,
      status: "idle",
      error: null,
      loading: false,
      started: false,
    });
    log("[notifications] стор остановлен (выход/сессия умерла)");
  },

  openStream: () => {
    if (!get().started) return;
    closeEventSource();
    reconnectTimer = clearTimer(reconnectTimer);
    set({ status: "connecting" });

    // Аутентификация — httpOnly-cookie JWT: EventSource отправляет куки
    // автоматически (same-origin /api в dev через прокси Vite, в проде
    // через nginx). withCredentials — страховка на случай явного
    // VITE_API_URL на другой домен.
    const es = new EventSource(`${API_BASE_URL}/notifications/stream`, {
      withCredentials: true,
    });
    eventSource = es;

    es.onopen = () => {
      reconnectAttempt = 0;
      lastMessageAt = Date.now();
      set({ status: "live" });
      log("[notifications] SSE подключён");
    };

    // Ресинк-маркер сервера: честный unread на момент подключения —
    // покрывает всё, что случилось, пока соединения не было.
    es.addEventListener("ready", (e) => {
      lastMessageAt = Date.now();
      try {
        const { unread } = JSON.parse(e.data);
        if (Number.isFinite(unread)) set({ unread: Number(unread) });
      } catch {
        /* ready — улучшение, не контракт */
      }
    });

    es.addEventListener("notification", (e) => {
      lastMessageAt = Date.now();
      try {
        get().handleIncoming(JSON.parse(e.data));
      } catch (err) {
        warn("[notifications] битая строка из SSE:", err?.message);
      }
    });

    // Keepalive: только кормим watchdog, state не трогаем.
    es.addEventListener("ping", () => {
      lastMessageAt = Date.now();
    });

    es.onerror = () => {
      // Не полагаемся на нативный авто-реконнект: при 401 (сессия умерла)
      // EventSource продолжал бы долбить сервер. Закрываем и ходим по
      // собственной лестнице; focus/visibility форсирует попытку раньше.
      closeEventSource();
      if (get().started) {
        set({ status: "polling" });
        scheduleReconnect();
      }
    };
  },

  /* Служебное: снятие window-листнеров в stop(). */
  _setListenersCleanup: (fn) => {
    get()._cleanupListeners = fn;
  },
  _cleanupListeners: null,
}));

/* Лестница реконнекта: 5с → 15с → 30с → 60с (потом 60с фикс). */
const scheduleReconnect = (delayOverride) => {
  reconnectTimer = clearTimer(reconnectTimer);
  const delay =
    delayOverride != null && delayOverride >= 0
      ? delayOverride
      : RECONNECT_STEPS_MS[Math.min(reconnectAttempt, RECONNECT_STEPS_MS.length - 1)];
  reconnectAttempt += 1;
  reconnectTimer = setTimeout(() => {
    if (useNotificationsStore.getState().started) {
      useNotificationsStore.getState().openStream();
    }
  }, delay);
};

/* ─── Привязка к сессии: старт при входе, стоп при выходе ─────────────── */

if (typeof window !== "undefined") {
  // Уже вошли (persisted-флаг) — стартуем сразу; иначе подпишемся на
  // переход isAuthenticated false → true (login/callback/checkAuth).
  if (useAuthStore.getState().isAuthenticated) {
    useNotificationsStore.getState().start();
  }
  useAuthStore.subscribe((state, prev) => {
    if (state.isAuthenticated && !prev.isAuthenticated) {
      useNotificationsStore.getState().start();
    }
    if (!state.isAuthenticated && prev.isAuthenticated) {
      useNotificationsStore.getState().stop();
    }
  });

  // Сессия умерла по 401 в apiClient (refresh не помог) — глобальное
  // событие; останавливаем поток до перезагрузки страницы.
  window.addEventListener("auth-logout", () => {
    useNotificationsStore.getState().stop();
  });
}

/* Гранулярные селекторы: только примитивы/стабильные ссылки — React 18
 * не ререндерится лишний раз (селектор, возвращающий новый объект,
 * рендерился бы на КАЖДЫЙ set стора). */
export const useNotificationsItems = () =>
  useNotificationsStore((s) => s.items);
export const useNotificationsUnread = () =>
  useNotificationsStore((s) => s.unread);
export const useNotificationsStatus = () =>
  useNotificationsStore((s) => s.status);
export const useNotificationsRevision = () =>
  useNotificationsStore((s) => s.revision);
export const useNotificationsError = () =>
  useNotificationsStore((s) => s.error);
export const useNotificationsLoading = () =>
  useNotificationsStore((s) => s.loading);

export default useNotificationsStore;
