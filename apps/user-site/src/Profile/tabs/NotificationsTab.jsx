import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import styles from "./NotificationsTab.module.css";
import { apiRequest } from "../../auth/apiClient";
import { useProfileData } from "../ProfileDataContext";
import { error as logError } from "../../lib/logger";
import {
  routeForNotification,
  kindFor,
  KIND_TINT,
  TypeIcon,
} from "../../components/layout/NotificationsBell";
import { Check, Retry, X } from "./icons";
import useTabEntrance from "./useTabEntrance";

/*
 * Вкладка «Уведомления» — центр уведомлений (аудит профиля, P0).
 *
 * Уведомления — единственный список пользователя, который растёт
 * автоматически и без его участия, поэтому он первым получает инфраструктуру
 * истории (паттерн 4.2): полная лента с дозагрузкой «Показать ещё» по 20
 * записей, фильтры «Все / Непрочитанные», «Прочитать все», удаление
 * отдельной записи и диплинки в сущности (резолвер колокольчика
 * routeForNotification переиспользуется).
 *
 * Колокольчик в шапке остаётся быстрым доступом к семи последним записям и
 * ведёт сюда футером «Смотреть все». Бейдж на вкладке — честный счётчик
 * непрочитанных по всей истории (GET /notifications/unread-count).
 *
 * URL-состояние: ?tab=notifications&nfilter=unread — фильтр переживает
 * reload, работает «назад» и шаринг.
 */

const PAGE_SIZE = 20;

const pluralizeRu = (n, one, few, many) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
};

const notificationsWord = (n) =>
  pluralizeRu(n, "уведомление", "уведомления", "уведомлений");

const unreadWord = (n) =>
  pluralizeRu(n, "непрочитанное", "непрочитанных", "непрочитанных");

const fmtDate = (iso) => {
  if (!iso) return "";
  return new Date(iso).toLocaleString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const FILTERS = [
  { key: "all", label: "Все" },
  { key: "unread", label: "Непрочитанные" },
];

const NotificationsTab = () => {
  const entranceRef = useTabEntrance();
  const navigate = useNavigate();
  const { refreshNotificationsUnread } = useProfileData();

  const [searchParams, setSearchParams] = useSearchParams();
  const filter =
    searchParams.get("nfilter") === "unread" ? "unread" : "all";

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(null); // null — ещё не известно
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [initialLoad, setInitialLoad] = useState(true);
  const [error, setError] = useState(null);
  const filterBtnRefs = useRef([]);

  const unreadOnly = filter === "unread";

  const setFilter = (key) => {
    const next = new URLSearchParams(searchParams);
    if (key === "unread") next.set("nfilter", "unread");
    else next.delete("nfilter");
    setSearchParams(next, { replace: true });
  };

  const load = useCallback(
    async (currentPage, { append = false } = {}) => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiRequest(
          `/notifications?page=${currentPage}&limit=${PAGE_SIZE}` +
            (unreadOnly ? "&unread=true" : ""),
        );
        const list = Array.isArray(data)
          ? data
          : (data?.items ?? []);
        const t = Array.isArray(data) ? null : Number(data?.total);
        const u = Array.isArray(data)
          ? null
          : Number(data?.totalUnread);
        setItems((prev) => (append && currentPage > 1 ? [...prev, ...list] : list));
        setTotal(Number.isFinite(t) ? t : null);
        if (Number.isFinite(u)) setUnreadCount(u);
      } catch (err) {
        logError("Не удалось загрузить уведомления:", err?.message);
        setError(err?.message || "Не удалось загрузить уведомления");
        if (!append) setItems([]);
      } finally {
        setLoading(false);
        setInitialLoad(false);
      }
    },
    [unreadOnly],
  );

  // Смена фильтра — новая первая страница.
  useEffect(() => {
    setPage(1);
    setInitialLoad(true);
    load(1);
  }, [load]);

  const hasMore =
    total !== null ? items.length < total : items.length === PAGE_SIZE;

  const loadMore = () => {
    if (loading || !hasMore) return;
    const next = page + 1;
    setPage(next);
    load(next, { append: true });
  };

  /* --- Оптимистичные операции (как в колокольчике) --- */

  const markOneRead = (id) => {
    const target = items.find((n) => n.id === id);
    if (!target || target.isRead) return;
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
    apiRequest(`/notifications/${id}/read`, { method: "PUT" })
      .then(refreshNotificationsUnread)
      .catch((e) => logError("Не отметить уведомление:", e?.message));
  };

  const markAllRead = () => {
    setItems((prev) =>
      unreadOnly
        ? prev.filter((n) => n.isRead)
        : prev.map((n) => ({ ...n, isRead: true })),
    );
    setUnreadCount(0);
    apiRequest("/notifications/read-all", { method: "PUT" })
      .then(refreshNotificationsUnread)
      .catch((e) => {
        logError("Не отметить уведомления:", e?.message);
        load(1);
      });
  };

  const removeOne = (id) => {
    const target = items.find((n) => n.id === id);
    setItems((prev) => prev.filter((n) => n.id !== id));
    setTotal((prev) => (prev !== null ? Math.max(0, prev - 1) : prev));
    if (target && !target.isRead) {
      setUnreadCount((prev) => Math.max(0, prev - 1));
    }
    apiRequest(`/notifications/${id}`, { method: "DELETE" })
      .then(refreshNotificationsUnread)
      .catch((e) => {
        logError("Не удалить уведомление:", e?.message);
        load(1);
      });
  };

  const openItem = (n) => {
    if (!n.isRead) markOneRead(n.id);
    navigate(routeForNotification(n));
  };

  /* --- Клавиатура фильтров (←/→/Home/End, паттерн вкладки «Баллы») --- */
  const onFilterKeyDown = (e) => {
    const idx = FILTERS.findIndex((f) => f.key === filter);
    let next = -1;
    if (e.key === "ArrowRight") next = (idx + 1) % FILTERS.length;
    else if (e.key === "ArrowLeft")
      next = (idx - 1 + FILTERS.length) % FILTERS.length;
    if (next >= 0) {
      e.preventDefault();
      setFilter(FILTERS[next].key);
      requestAnimationFrame(() => filterBtnRefs.current[next]?.focus());
    }
  };

  const shownLine = useMemo(() => {
    if (total === null) return null;
    return `Показано ${items.length.toLocaleString("ru-RU")} из ${total.toLocaleString("ru-RU")} ${notificationsWord(total)}`;
  }, [items.length, total]);

  /* --- Состояния --- */

  if (initialLoad && loading) {
    return (
      <div className={styles.tab} aria-busy="true">
        <div className={styles.headSkeleton} />
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={styles.rowSkeleton} />
        ))}
      </div>
    );
  }

  if (error && items.length === 0) {
    return (
      <div className={styles.tab}>
        <div className={styles.errorPanel} role="alert">
          <span className={styles.errorTitle}>
            Не удалось загрузить уведомления
          </span>
          <span className={styles.errorText}>{error}</span>
          <button
            type="button"
            className={styles.retryBtn}
            onClick={() => {
              setInitialLoad(true);
              setPage(1);
              load(1);
            }}
            disabled={loading}
          >
            <Retry size={13} />
            {loading ? "Загрузка…" : "Повторить"}
          </button>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className={styles.tab} ref={entranceRef}>
        <div className={styles.emptyPanel}>
          <h3 className={styles.emptyTitle}>
            {unreadOnly ? "Непрочитанных нет" : "Пока тихо"}
          </h3>
          <p className={styles.emptyText}>
            {unreadOnly
              ? "Все уведомления прочитаны — новые появятся после регистраций, заказов и начисления баллов."
              : "Уведомления появятся после регистраций на события, заказов в магазине и начисления баллов."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.tab} ref={entranceRef}>
      {/* Тулбар: фильтры + счётчик непрочитанных + «Прочитать все» */}
      <div className={styles.toolbar}>
        <div
          className={styles.filterGroup}
          role="radiogroup"
          aria-label="Фильтр уведомлений"
          onKeyDown={onFilterKeyDown}
        >
          {FILTERS.map((f, i) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                ref={(el) => {
                  filterBtnRefs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                className={`${styles.filterBtn} ${active ? styles.filterBtnActive : ""}`}
                onClick={() => setFilter(f.key)}
              >
                {f.label}
                {f.key === "unread" && unreadCount > 0 && (
                  <span className={styles.filterCounter} aria-hidden="true">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className={styles.toolbarRight}>
          {unreadCount > 0 && (
            <span className={styles.unreadLine} role="status">
              {unreadCount} {unreadWord(unreadCount)}
            </span>
          )}
          {unreadCount > 0 && (
            <button
              type="button"
              className={styles.readAllBtn}
              onClick={markAllRead}
              disabled={loading}
            >
              <Check size={13} />
              Прочитать все
            </button>
          )}
        </div>
      </div>

      {/* Лента уведомлений */}
      <ul className={styles.list} role="list">
        {items.map((n) => {
          const kind = kindFor(n);
          return (
            <li key={n.id} className={styles.item}>
              <button
                type="button"
                className={`${styles.itemMain} ${n.isRead ? "" : styles.itemUnread}`}
                onClick={() => openItem(n)}
                title="Открыть"
              >
                <span
                  className={styles.itemKind}
                  style={{ color: KIND_TINT[kind] || KIND_TINT.info }}
                  aria-hidden="true"
                >
                  <TypeIcon kind={kind} />
                </span>
                <span className={styles.itemText}>
                  <span className={styles.itemTitle}>{n.title}</span>
                  <span className={styles.itemMessage}>{n.message}</span>
                  <span className={styles.itemTime}>{fmtDate(n.createdAt)}</span>
                </span>
                {!n.isRead && (
                  <span className={styles.itemDot} aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                className={styles.itemDelete}
                onClick={() => removeOne(n.id)}
                aria-label={`Удалить уведомление: ${n.title}`}
                title="Удалить"
              >
                <X size={14} />
              </button>
            </li>
          );
        })}
      </ul>

      {/* Дозагрузка + счётчик показанного */}
      {shownLine && (
        <p className={styles.shownLine} role="status">
          {shownLine}
        </p>
      )}
      {loading && (
        <ul className={styles.list} aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <li key={`sk-${i}`} className={styles.item}>
              <div className={styles.rowSkeleton} />
            </li>
          ))}
        </ul>
      )}
      {hasMore && (
        <button
          type="button"
          className={styles.loadMoreBtn}
          onClick={loadMore}
          disabled={loading}
        >
          {loading ? (
            <>
              <span className={styles.spinner} />
              Загрузка…
            </>
          ) : (
            <>Показать ещё {PAGE_SIZE}</>
          )}
        </button>
      )}
    </div>
  );
};

export default NotificationsTab;
