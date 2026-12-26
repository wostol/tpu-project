import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import styles from "./NotificationsTab.module.css";
import { apiRequest } from "../../auth/apiClient";
import { error as logError } from "../../lib/logger";
// Live-обновления: общий стор уведомлений (SSE + ресинки) — см.
// notificationsStore.js. unread — честный счётчик из стора; revision
// растёт на каждое живое поступление — по нему вкладка перезагружает
// первую страницу, чтобы новые записи появлялись без перезагрузки.
import useNotificationsStore, {
  useNotificationsUnread as useLiveUnread,
  useNotificationsRevision,
} from "../../notifications/notificationsStore";
// Общий сегмент-переключатель приложения (v4.1): одна геометрия
// и одно движение для фильтров всех страниц.
import SegmentedControl from "../../components/ui/SegmentedControl";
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
 * непрочитанных по всей истории — теперь из общего стора: пометки здесь
 * синхронизируют колокол мгновенно, новые записи приходят по SSE-пушу
 * (пересборка первой страницы по revision), даже если их создал админ.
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

const NotificationsTab = () => {
  const entranceRef = useTabEntrance();
  const navigate = useNavigate();
  // Счётчик непрочитанных живёт в общем сторе уведомлений — колокол,
  // бейдж профиля и эта вкладка синхронны без перезагрузок.
  const store = useNotificationsStore.getState;

  const [searchParams, setSearchParams] = useSearchParams();
  const filter = searchParams.get("nfilter") === "unread" ? "unread" : "all";

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(null); // null — ещё не известно
  const liveUnread = useLiveUnread(); // честный бейдж из общего стора
  const revision = useNotificationsRevision();
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [initialLoad, setInitialLoad] = useState(true);
  const [error, setError] = useState(null);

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
        const list = Array.isArray(data) ? data : (data?.items ?? []);
        const t = Array.isArray(data) ? null : Number(data?.total);
        setItems((prev) =>
          append && currentPage > 1 ? [...prev, ...list] : list,
        );
        setTotal(Number.isFinite(t) ? t : null);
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

  /* Live-поступления (SSE): revision вырос → что-то появилось, пока
   * вкладка открыта. Пересобираем ПЕРВУЮ страницу — новые записи
   * встают сверху, счётчики берутся из стора. Не рвём пейджинг, пока
   * пользователь на первой странице (append-режим); если он углубился
   * в историю — тихий ресинк первой страницы всё равно честнее стагнации.
   * initialLoad-guard: не гоняем перезагрузку поверх скелетона.
   */
  const firstRevisionRef = useRef(revision);
  useEffect(() => {
    if (revision === firstRevisionRef.current) return;
    firstRevisionRef.current = revision;
    if (initialLoad) return;
    load(1);
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revision]);

  const hasMore =
    total !== null ? items.length < total : items.length === PAGE_SIZE;

  const loadMore = () => {
    if (loading || !hasMore) return;
    const next = page + 1;
    setPage(next);
    load(next, { append: true });
  };

  /* --- Оптимистичные операции — локальный список + общий стор ---
   * Мутация идёт в общий стор уведомлений (он же кормит колокол и
   * бейдж профиля): прочитал/удалил здесь — бейдж в шапке уехал
   * мгновенно, без перезагрузки. Локальный items (своя пагинация
   * по 20) обновляем тут же — как раньше. */

  const markOneRead = (n) => {
    if (!n || n.isRead) return;
    setItems((prev) =>
      prev.map((x) => (x.id === n.id ? { ...x, isRead: true } : x)),
    );
    store().markOneRead(n);
  };

  const markAllRead = () => {
    setItems((prev) =>
      unreadOnly
        ? prev.filter((n) => n.isRead)
        : prev.map((n) => ({ ...n, isRead: true })),
    );
    store().markAllRead();
  };

  const removeOne = (n) => {
    setItems((prev) => prev.filter((x) => x.id !== n.id));
    setTotal((prev) => (prev !== null ? Math.max(0, prev - 1) : prev));
    store().removeOne(n);
  };

  const openItem = (n) => {
    if (!n.isRead) markOneRead(n);
    navigate(routeForNotification(n));
  };

  /* --- Live-строка: сколько записей в текущем фильтре (§7.2) --- */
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
      {/* Тулбар: фильтры + счётчик непрочитанных + «Прочитать все».
          Сегмент — общий SegmentedControl (radiogroup): зелёный бейдж
          непрочитанных — success-пара §2.6, на активном сегменте
          становится белилами 18%. */}
      <div className={styles.toolbar}>
        <SegmentedControl
          variant="radio"
          label="Фильтр уведомлений"
          items={[
            { key: "all", label: "Все" },
            {
              key: "unread",
              label: "Непрочитанные",
              count:
                liveUnread > 0
                  ? liveUnread > 99
                    ? "99+"
                    : liveUnread
                  : undefined,
              tone: "success",
            },
          ]}
          value={filter}
          onChange={setFilter}
        />

        <div className={styles.toolbarRight}>
          {liveUnread > 0 && (
            <span className={styles.unreadLine} role="status">
              {liveUnread} {unreadWord(liveUnread)}
            </span>
          )}
          {liveUnread > 0 && (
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
                  <span className={styles.itemTime}>
                    {fmtDate(n.createdAt)}
                  </span>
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
