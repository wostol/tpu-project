import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./OverviewTab.module.css";
import { apiList, apiRequest } from "../../auth/apiClient";
import { useProfileData } from "../ProfileDataContext";
import {
  getTypeMeta,
  formatDate,
  formatEventDate,
  pluralizePoints,
} from "./pointsUtils";
import { registrationRoleLabel } from "../../lib/statuses";
import { daysUntilText, orderNumberText } from "../../lib/format";
import {
  Calendar,
  Location,
  Clock,
  ArrowRight,
  Trophy,
  ShoppingBag,
  Retry,
  Plus,
  Minus,
  Receipt,
  Info,
  Bell,
  Users,
  Check,
} from "./icons";

/*
 * Вкладка «Обзор» — лист фактов, не приветствие (UX-спека, раздел 1).
 *
 * 1. Лента фактов (3 числа, одна строка): +баллы за неделю · событий
 *    впереди · заказов готово к выдаче.
 * 2. Билет на ближайшее событие: дата-блок ДД.MM, чип роли
 *    (участник/капитан/болельщик), «через N дней», место,
 *    [Открыть событие] и [Отменить запись].
 * 3. Последние 5 операций (+/−, табличные цифры).
 * 4. Быстрые ссылки — РАЗНЫЕ по весу (не одинаковые карточки): полка
 *    трофеев, мои команды, справка по физ-ре, избранное.
 * 5. Тихая строка прогресса: «до «Золотого льва» — 160 баллов».
 * 6. (desktop ≥1024) правый rail: уведомления из GET /notifications
 *    с непрочитанными и «Прочитать все» (PUT /notifications/read-all).
 *
 * F1 (P0): `Info` используется в ленте операций — теперь импортирован
 * (раньше ReferenceError на любой операции с нулём).
 *
 * Пустое состояние — честная строка «Пока нет начислений — баллы
 * приходят после отметки присутствия», а не карточка-заглушка.
 */

const RECENT_LIMIT = 5;
const RAIL_LIMIT = 5;

const formatPoints = (n) => Number(n).toLocaleString("ru-RU");

const pluralizeRu = (n, one, few, many) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
};

const OverviewTab = () => {
  const {
    profile,
    totalPoints,
    lifetimePoints,
    nextLevel,
    allLevels,
    orders,
    refreshProfile,
  } = useProfileData();

  /* --- последние операции: загрузка / ошибка / данные --- */
  const [recent, setRecent] = useState(null); // null = loading, [] = empty
  const [recentError, setRecentError] = useState(null);
  const [recentLoading, setRecentLoading] = useState(false);

  const fetchRecent = useCallback(async () => {
    setRecentLoading(true);
    setRecentError(null);
    try {
      const { items } = await apiList(
        `/profile/points?page=1&limit=${RECENT_LIMIT}`,
      );
      setRecent(items);
    } catch (err) {
      setRecentError(err?.message || "Не удалось загрузить операции");
      setRecent([]);
    } finally {
      setRecentLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecent();
  }, [fetchRecent]);

  /* --- записи на мероприятия (GET /events/my) --- */
  const [events, setEvents] = useState(null);
  const [eventsError, setEventsError] = useState(false);
  const [cancelBusy, setCancelBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    apiList("/events/my")
      .then(({ items }) => {
        if (!alive) return;
        setEvents(items);
        setEventsError(false);
      })
      .catch(() => {
        if (!alive) return;
        setEvents([]);
        setEventsError(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const upcomingEvents = useMemo(() => {
    if (!events) return [];
    const now = new Date();
    return events
      .filter((e) => e.isRegistered && new Date(e.startDate) > now)
      .sort((a, b) => new Date(a.startDate) - new Date(b.startDate));
  }, [events]);

  const nearestEvent = upcomingEvents[0] || null;

  /* Отмена записи — то же действие, что на странице события. */
  const cancelRegistration = async () => {
    if (!nearestEvent || cancelBusy) return;
    setCancelBusy(true);
    try {
      await apiRequest(`/events/${nearestEvent.id}/unregister`, {
        method: "DELETE",
      });
      setEvents((prev) => (prev ?? []).filter((e) => e.id !== nearestEvent.id));
      await refreshProfile();
    } catch {
      setEventsError(true);
    } finally {
      setCancelBusy(false);
    }
  };

  /* --- три факта для верхней ленты --- */
  const facts = useMemo(() => {
    const weekAgo = Date.now() - 7 * 86400000;
    const weekItems = (recent || []).filter((op) => {
      const t = new Date(op.createdAt).getTime();
      return Number.isFinite(t) && t >= weekAgo;
    });
    const weekPoints = weekItems.reduce(
      (sum, op) => sum + Number(op.points || 0),
      0,
    );
    const ordersReady = (orders || []).filter(
      (o) => o.status === "ready",
    ).length;
    return {
      weekPoints,
      eventsAhead: upcomingEvents.length,
      ordersReady,
    };
  }, [recent, orders, upcomingEvents]);

  const hasFacts =
    facts.weekPoints !== 0 || facts.eventsAhead > 0 || facts.ordersReady > 0;

  /* --- «до следующего уровня N» --- */
  const nextLevelHint = useMemo(() => {
    if (!nextLevel || !allLevels?.length) return null;
    const need = Math.max(
      0,
      Number(nextLevel.minPoints) - Number(lifetimePoints),
    );
    if (need <= 0) return null;
    return { need, name: nextLevel.name };
  }, [nextLevel, allLevels, lifetimePoints]);

  const firstName =
    profile?.firstName ||
    (profile?.fullName || "").split(" ")[0] ||
    "спортсмен";

  /* --- rail уведомлений (desktop ≥1024, спека раздел 1.6) --- */
  const [notifications, setNotifications] = useState(null);
  const [notificationsError, setNotificationsError] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      const { items } = await apiList(`/notifications?limit=${RAIL_LIMIT}`);
      setNotifications(items);
      setNotificationsError(false);
    } catch {
      setNotifications([]);
      setNotificationsError(true);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const unreadCount = useMemo(
    () => (notifications ?? []).filter((n) => !n.isRead).length,
    [notifications],
  );

  const markAllRead = async () => {
    try {
      await apiRequest("/notifications/read-all", { method: "PUT" });
      setNotifications((prev) =>
        (prev ?? []).map((n) => ({ ...n, isRead: true })),
      );
    } catch {
      setNotificationsError(true);
    }
  };

  return (
    <div className={styles.overviewTab}>
      <div className={styles.overviewGrid}>
        <div className={styles.overviewMain}>
          {/* 1. ЛЕНТА ФАКТОВ */}
          <section
            className={styles.factsRibbon}
            aria-label="Сводка за неделю"
            aria-live="polite"
          >
            <span className={styles.factsRibbonLabel}>Эта неделя</span>
            {hasFacts ? (
              <>
                {facts.weekPoints !== 0 && (
                  <span className={styles.factItem}>
                    <span
                      className={`${styles.factItemIcon} ${
                        facts.weekPoints > 0 ? "" : styles.factItemIconSteel
                      }`}
                    >
                      {facts.weekPoints > 0 ? (
                        <Plus size={14} />
                      ) : (
                        <Minus size={14} />
                      )}
                    </span>
                    <span
                      className={`${styles.factItemValue} ${
                        facts.weekPoints > 0
                          ? styles.factItemValuePositive
                          : styles.factItemValueDanger
                      }`}
                    >
                      {facts.weekPoints > 0 ? "+" : ""}
                      {formatPoints(facts.weekPoints)}
                    </span>
                    <span>{pluralizePoints(Math.abs(facts.weekPoints))}</span>
                  </span>
                )}
                {facts.weekPoints !== 0 && facts.eventsAhead > 0 && (
                  <span className={styles.factDot} aria-hidden="true" />
                )}
                {facts.eventsAhead > 0 && (
                  <span className={styles.factItem}>
                    <span className={styles.factItemIcon}>
                      <Calendar size={14} />
                    </span>
                    <span className={styles.factItemValue}>
                      {facts.eventsAhead}
                    </span>
                    <span>
                      {pluralizeRu(
                        facts.eventsAhead,
                        "событие",
                        "события",
                        "событий",
                      )}
                    </span>
                  </span>
                )}
                {facts.eventsAhead > 0 && facts.ordersReady > 0 && (
                  <span className={styles.factDot} aria-hidden="true" />
                )}
                {facts.ordersReady > 0 && (
                  <span className={styles.factItem}>
                    <span className={styles.factItemIcon}>
                      <ShoppingBag size={14} />
                    </span>
                    <span className={styles.factItemValue}>
                      {facts.ordersReady}
                    </span>
                    <span>готово к выдаче</span>
                  </span>
                )}
              </>
            ) : (
              <span className={styles.emptyText}>
                На этой неделе ничего нового — запишитесь на мероприятие или
                загляните в магазин.
              </span>
            )}
          </section>

          {/* 2. БЛИЖАЙШЕЕ МЕРОПРИЯТИЕ — БИЛЕТ */}
          {events === null ? (
            <div
              className={styles.panelCard}
              aria-busy="true"
              aria-live="polite"
            >
              <div className={styles.panelHead}>
                <h3 className={styles.panelTitle}>Ближайшая запись</h3>
              </div>
              <div className={styles.padBlock}>
                <div
                  className={`${styles.skeleton} ${styles.skeletonBlock}`}
                  style={{ height: 96 }}
                />
              </div>
            </div>
          ) : eventsError ? (
            <div className={styles.panelCard}>
              <div className={styles.panelHead}>
                <h3 className={styles.panelTitle}>Ближайшая запись</h3>
              </div>
              <div className={styles.padBlock}>
                <div className={styles.retryBar}>
                  <span className={styles.retryBarIcon}>
                    <Retry size={16} />
                  </span>
                  <span>Не удалось загрузить записи.</span>
                </div>
              </div>
            </div>
          ) : nearestEvent ? (
            <article
              className={styles.ticketCard}
              aria-label={`Билет на мероприятие ${nearestEvent.title}`}
            >
              <div className={styles.ticketDate} aria-hidden="true">
                <span className={styles.ticketDateDay}>
                  {new Date(nearestEvent.startDate)
                    .getDate()
                    .toString()
                    .padStart(2, "0")}
                </span>
                <span className={styles.ticketDateMonth}>
                  {new Date(nearestEvent.startDate).toLocaleString("ru-RU", {
                    month: "short",
                  })}
                </span>
                <span className={styles.ticketDateYear}>
                  {new Date(nearestEvent.startDate).getFullYear()}
                </span>
              </div>
              <div className={styles.ticketPerf} aria-hidden="true" />
              <div className={styles.ticketBody}>
                <h3 className={styles.ticketTitle}>{nearestEvent.title}</h3>
                <div className={styles.ticketMeta}>
                  <span
                    className={`${styles.ticketRole} ${
                      nearestEvent.userRegistration?.role === "fan"
                        ? ""
                        : styles.ticketRoleParticipant
                    }`}
                  >
                    {registrationRoleLabel(
                      nearestEvent.userRegistration?.role ||
                        nearestEvent.registrationType,
                      nearestEvent.userRegistration?.isCaptain,
                    )}
                  </span>
                  {nearestEvent.location && (
                    <span className={styles.ticketMetaItem}>
                      <span className={styles.ticketMetaIcon}>
                        <Location size={13} />
                      </span>
                      {nearestEvent.location}
                    </span>
                  )}
                  <span className={styles.ticketMetaItem}>
                    <span className={styles.ticketMetaIcon}>
                      <Clock size={13} />
                    </span>
                    {formatEventDate(nearestEvent.startDate)}
                  </span>
                  {(() => {
                    const txt = daysUntilText(nearestEvent.startDate);
                    return txt ? (
                      <span className={styles.ticketCountdown}>{txt}</span>
                    ) : null;
                  })()}
                </div>
                {/* Действия билета (спека): открыть событие / отменить запись */}
                <div className={styles.ticketActions}>
                  <Link
                    to={`/event/${nearestEvent.id}`}
                    className={styles.ticketCta}
                  >
                    Открыть событие
                    <ArrowRight size={14} />
                  </Link>
                  <button
                    type="button"
                    className={styles.ticketCancel}
                    onClick={cancelRegistration}
                    disabled={cancelBusy}
                  >
                    {cancelBusy ? "Отменяем…" : "Отменить запись"}
                  </button>
                </div>
              </div>
            </article>
          ) : (
            <div className={styles.panelCard}>
              <div className={styles.panelHead}>
                <h3 className={styles.panelTitle}>Ближайшая запись</h3>
                <Link to="/events" className={styles.panelLink}>
                  Мероприятия <ArrowRight size={13} />
                </Link>
              </div>
              <p className={`${styles.emptyText} ${styles.padBlockWide}`}>
                Активных записей нет — выберите событие и получите баллы.
              </p>
            </div>
          )}

          {/* 3. ЛЕНТА ПОСЛЕДНИХ ОПЕРАЦИЙ */}
          <section className={styles.panelCard} aria-label="Последние операции">
            <div className={styles.panelHead}>
              <h3 className={styles.panelTitle}>Последние операции</h3>
              <Link to="/profile?tab=points" className={styles.panelLink}>
                Вся история <ArrowRight size={13} />
              </Link>
            </div>

            {recent === null && !recentError ? (
              <ul
                className={styles.recentList}
                aria-busy="true"
                aria-live="polite"
              >
                {[0, 1, 2, 3].map((i) => (
                  <li key={i} className={styles.recentItem}>
                    <span
                      className={`${styles.skeleton} ${styles.recentGlyph}`}
                    />
                    <div className={styles.recentBody}>
                      <span
                        className={`${styles.skeleton} ${styles.skeletonLine} ${styles.skeletonLineMedium}`}
                      />
                      <span
                        className={`${styles.skeleton} ${styles.skeletonLine} ${styles.skeletonLineShort}`}
                        style={{ height: 10 }}
                      />
                    </div>
                    <span
                      className={`${styles.skeleton} ${styles.skeletonRowTail}`}
                    />
                  </li>
                ))}
              </ul>
            ) : recentError ? (
              <div className={styles.padBlock}>
                <div className={styles.retryBar}>
                  <span className={styles.retryBarIcon}>
                    <Retry size={16} />
                  </span>
                  <span>{recentError}</span>
                  <button
                    type="button"
                    className={styles.retryBtn}
                    onClick={fetchRecent}
                    disabled={recentLoading}
                  >
                    <Retry size={13} />
                    {recentLoading ? "Загрузка…" : "Повторить"}
                  </button>
                </div>
              </div>
            ) : recent.length === 0 ? (
              <p className={`${styles.emptyText} ${styles.padBlockWide}`}>
                Пока нет начислений — баллы приходят после отметки присутствия.
              </p>
            ) : (
              <ul className={styles.recentList}>
                {recent.map((item) => {
                  const points = Number(item.points) || 0;
                  const isPositive = points > 0;
                  const isZero = points === 0;
                  const meta = getTypeMeta(item.reason, points);
                  const date = formatDate(item.createdAt);
                  const Glyph =
                    meta.role === "income"
                      ? Plus
                      : meta.role === "expense"
                        ? Minus
                        : Info;
                  return (
                    <li key={item.id} className={styles.recentItem}>
                      <span
                        className={`${styles.recentGlyph} ${
                          isPositive
                            ? styles.recentGlyphIncome
                            : isZero
                              ? ""
                              : styles.recentGlyphExpense
                        }`}
                      >
                        <Glyph size={14} />
                      </span>
                      <div className={styles.recentBody}>
                        <span className={styles.recentType}>{meta.label}</span>
                        <span className={styles.recentMeta}>
                          {item.reason ? `${item.reason} · ` : ""}
                          {date.day} {date.month} · {date.time}
                        </span>
                      </div>
                      <span
                        className={`${styles.recentAmount} ${
                          isPositive
                            ? styles.recentAmountPositive
                            : isZero
                              ? styles.recentAmountZero
                              : styles.recentAmountNegative
                        }`}
                      >
                        {isPositive ? "+" : ""}
                        {formatPoints(points)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {/* 4. БЫСТРЫЕ ССЫЛКИ — разные по весу (спека) */}
          <nav className={styles.quickLinks} aria-label="Быстрые действия">
            <Link
              to="/profile?tab=achievements"
              className={`${styles.quickLink} ${styles.quickLinkMain}`}
            >
              <span className={styles.quickLinkIcon}>
                <Trophy size={16} />
              </span>
              Полка трофеев
              <span className={styles.quickLinkSub}>
                достижения и путь уровней
              </span>
            </Link>
            <Link
              to="/profile?tab=teams"
              className={`${styles.quickLink} ${styles.quickLinkMain}`}
            >
              <span className={styles.quickLinkIcon}>
                <Users size={16} />
              </span>
              Мои команды
              <span className={styles.quickLinkSub}>составы и заявки</span>
            </Link>
            <Link to="/profile?tab=points" className={styles.quickLink}>
              <span className={styles.quickLinkIcon}>
                <Receipt size={16} />
              </span>
              Справка по физ-ре
              <span className={styles.quickLinkSub}>баллы и зачёт</span>
            </Link>
            <Link to="/favorites" className={styles.quickLink}>
              <span className={styles.quickLinkIcon}>
                <Calendar size={16} />
              </span>
              Избранное
              <span className={styles.quickLinkSub}>мои мероприятия</span>
            </Link>
          </nav>

          {/* 5. ТИХАЯ СТРОКА ПРОГРЕССА */}
          {nextLevelHint && (
            <div className={styles.nextLevelHint}>
              <span>
                До «{nextLevelHint.name}» —{" "}
                <span className={styles.nextLevelHintStrong}>
                  {formatPoints(nextLevelHint.need)}{" "}
                  {pluralizePoints(nextLevelHint.need)}
                </span>
                . Уровень определяется заработанными за всё время баллами.
              </span>
            </div>
          )}
        </div>

        {/* 6. RAIL УВЕДОМЛЕНИЙ (desktop ≥1024) */}
        <aside className={styles.rail} aria-label="Уведомления">
          <div className={styles.railHead}>
            <span className={styles.railTitle}>
              <Bell size={14} /> Уведомления
            </span>
            {unreadCount > 0 && (
              <span className={styles.railUnreadBadge}>{unreadCount}</span>
            )}
          </div>

          {notifications === null ? (
            <div className={styles.railBody} aria-busy="true">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className={`${styles.skeleton} ${styles.railSkeletonRow}`}
                />
              ))}
            </div>
          ) : notificationsError ? (
            <div className={styles.railBody}>
              <p className={styles.railHint}>
                Не удалось загрузить уведомления.
              </p>
              <button
                type="button"
                className={styles.railReadAll}
                onClick={loadNotifications}
              >
                <Retry size={12} /> Повторить
              </button>
            </div>
          ) : notifications.length === 0 ? (
            <div className={styles.railBody}>
              <p className={styles.railHint}>
                Пока тихо — уведомления приходят после регистраций, заказов и
                начисления баллов.
              </p>
            </div>
          ) : (
            <div className={styles.railBody}>
              <ul className={styles.railList}>
                {notifications.map((n) => (
                  <li
                    key={n.id}
                    className={`${styles.railItem} ${
                      n.isRead ? "" : styles.railItemUnread
                    }`}
                  >
                    <span className={styles.railItemTitle}>{n.title}</span>
                    {n.message && (
                      <span className={styles.railItemMessage}>
                        {n.message}
                      </span>
                    )}
                    <span className={styles.railItemDate}>
                      {formatDate(n.createdAt).day}{" "}
                      {formatDate(n.createdAt).month}
                    </span>
                    {!n.isRead && (
                      <Check size={12} className={styles.railItemReadIcon} />
                    )}
                  </li>
                ))}
              </ul>
              {unreadCount > 0 && (
                <button
                  type="button"
                  className={styles.railReadAll}
                  onClick={markAllRead}
                >
                  Прочитать все
                </button>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};

export default OverviewTab;
