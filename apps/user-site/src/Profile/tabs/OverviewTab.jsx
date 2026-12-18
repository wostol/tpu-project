import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./OverviewTab.module.css";
import { apiRequest } from "../../auth/apiClient";
import { useProfileData } from "../ProfileDataContext";
import {
  getTypeMeta,
  formatDate,
  formatEventDate,
  pluralizePoints,
} from "./pointsUtils";
import {
  Calendar,
  Location,
  Clock,
  ArrowRight,
  Trophy,
  ShoppingBag,
  Sparkle,
  Retry,
  Plus,
  Minus,
  Receipt,
} from "./icons";

/*
 * Вкладка «Обзор» — лист фактов, а не приветствие.
 *
 * Сверху — узкая лента с тремя производными от данных фактами:
 *   - баллов на этой неделе (по последним операциям);
 *   - событий впереди (записан и startDate > сейчас);
 *   - заказов готово к выдаче.
 * Если фактов нет — честная пустая строка вместо «загрузки…».
 *
 * Ниже — билет на ближайшее мероприятие (дата-блок, роль-чип, обратный
 * отсчёт «через N дней», место, CTA) и лента последних операций
 * (со скелетонами и retry на ошибку сети). В конце — ряд быстрых ссылок
 * (НЕ три одинаковые карточки) и тихий намёк «до следующего уровня N».
 *
 * Данные берутся из ProfileDataContext (useProfileData) + локальные
 * fetch-эффекты для операций и записей.
 */

const RECENT_LIMIT = 5;

const formatPoints = (n) => Number(n).toLocaleString("ru-RU");

/* Русское склонение по числу: pluralizeRu(2, "событие","события","событий").
   Используется там, где pluralizePoints (заточен под «балл») не подходит. */
const pluralizeRu = (n, one, few, many) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
};

const dayDiff = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((target - today) / 86400000);
};

const countdownText = (iso) => {
  const diff = dayDiff(iso);
  if (diff === null) return "";
  if (diff < 0) return "событие прошло";
  if (diff === 0) return "сегодня";
  if (diff === 1) return "завтра";
  return `через ${diff} ${pluralizeRu(diff, "день", "дня", "дней")}`;
};

const OverviewTab = () => {
  const {
    user,
    userFullName,
    userGroup,
    userFaculty,
    totalPoints,
    lifetimePoints,
    currentLevel,
    nextLevel,
    allLevels,
    orders,
  } = useProfileData();

  /* --- последние операции: загрузка / ошибка / данные --- */
  const [recent, setRecent] = useState(null); // null = loading, [] = empty
  const [recentError, setRecentError] = useState(null);
  const [recentLoading, setRecentLoading] = useState(false);

  const fetchRecent = async () => {
    setRecentLoading(true);
    setRecentError(null);
    try {
      const data = await apiRequest(
        `/profile/points?page=1&limit=${RECENT_LIMIT}`,
      );
      const items = Array.isArray(data)
        ? data
        : (data?.data ?? data?.items ?? []);
      setRecent(items);
    } catch (err) {
      setRecentError(err?.message || "Не удалось загрузить операции");
      setRecent([]);
    } finally {
      setRecentLoading(false);
    }
  };

  useEffect(() => {
    fetchRecent();
  }, []);

  /* --- записи на мероприятия --- */
  const [events, setEvents] = useState(null);
  const [eventsError, setEventsError] = useState(false);

  useEffect(() => {
    let alive = true;
    apiRequest("/events/my")
      .then((data) => {
        if (!alive) return;
        const list = Array.isArray(data) ? data : (data?.data ?? []);
        setEvents(list);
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

  /* --- три факта для верхней ленты --- */
  const facts = useMemo(() => {
    const now = Date.now();
    const weekAgo = now - 7 * 86400000;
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

  /* --- «до следующего уровня N» — выводим только если выводимо --- */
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
    user?.firstName || (userFullName || "").split(" ")[0] || "спортсмен";

  return (
    <div className={styles.overviewTab}>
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
        <div className={styles.panelCard} aria-busy="true" aria-live="polite">
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Ближайшая запись</h2>
          </div>
          <div className={styles.panelBodyTop}>
            <div className={`${styles.skeleton} ${styles.skeletonTicket}`} />
          </div>
        </div>
      ) : eventsError ? (
        <div className={styles.panelCard}>
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Ближайшая запись</h2>
          </div>
          <div className={styles.panelBody}>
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
            <h2 className={styles.ticketTitle}>{nearestEvent.title}</h2>
            <div className={styles.ticketMeta}>
              <span
                className={`${styles.ticketRole} ${
                  nearestEvent.role === "fan"
                    ? ""
                    : styles.ticketRoleParticipant
                }`}
              >
                {nearestEvent.role === "fan" ? "Зритель" : "Участник"}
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
                const txt = countdownText(nearestEvent.startDate);
                if (!txt) return null;
                return <span className={styles.ticketCountdown}>{txt}</span>;
              })()}
            </div>
          </div>
          <div className={styles.ticketCtaWrap}>
            <Link
              to="/favorites"
              className={styles.ticketCta}
              aria-label={`Перейти к моим мероприятиям: ${nearestEvent.title}`}
            >
              Мои мероприятия
              <ArrowRight size={14} />
            </Link>
          </div>
        </article>
      ) : (
        <div className={styles.panelCard}>
          <div className={styles.panelHead}>
            <h2 className={styles.panelTitle}>Ближайшая запись</h2>
            <Link to="/events" className={styles.panelLink}>
              Мероприятия <ArrowRight size={13} />
            </Link>
          </div>
          <p className={`${styles.emptyText} ${styles.panelBody}`}>
            Активных записей нет — выберите событие и получите баллы.
          </p>
        </div>
      )}

      {/* 3. ЛЕНТА ПОСЛЕДНИХ ОПЕРАЦИЙ */}
      <section className={styles.panelCard} aria-label="Последние операции">
        <div className={styles.panelHead}>
          <h2 className={styles.panelTitle}>Последние операции</h2>
          <Link to="/profile?tab=points" className={styles.panelLink}>
            Вся история <ArrowRight size={13} />
          </Link>
        </div>

        {recent === null && !recentError ? (
          <ul className={styles.recentList} aria-busy="true" aria-live="polite">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className={styles.recentItem}>
                <span className={`${styles.skeleton} ${styles.recentGlyph}`} />
                <div className={styles.recentBody}>
                  <span
                    className={`${styles.skeleton} ${styles.skeletonLine} ${styles.skeletonLineMedium}`}
                  />
                  <span
                    className={`${styles.skeleton} ${styles.skeletonLine} ${styles.skeletonLineShort} ${styles.skeletonLineThin}`}
                  />
                </div>
                <span
                  className={`${styles.skeleton} ${styles.skeletonRowTail}`}
                />
              </li>
            ))}
          </ul>
        ) : recentError ? (
          <div className={styles.panelBody}>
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
          <p className={`${styles.emptyText} ${styles.panelBody}`}>
            Пока нет операций — запишитесь на мероприятие и получите первые
            баллы.
          </p>
        ) : (
          <ul className={styles.recentList}>
            {recent.map((item) => {
              const points = Number(item.points) || 0;
              const isPositive = points > 0;
              const isZero = points === 0;
              /* Спека «Баллы» §2: возврат — red-тон, списание — нейтральное */
              const isRefund =
                item.entryType === "refund" ||
                /^возврат/i.test(item.reason || "");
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
                      isRefund
                        ? styles.recentGlyphRefund
                        : isPositive
                          ? styles.recentGlyphIncome
                          : isZero
                            ? ""
                            : ""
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
                      isRefund
                        ? styles.recentAmountRefund
                        : isPositive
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

      {/* 4. БЫСТРЫЕ ССЫЛКИ — ОДНА СТРОКА КОМПАКТНЫХ ДЕЙСТВИЙ */}
      <nav className={styles.quickLinks} aria-label="Быстрые действия">
        <Link to="/events" className={styles.quickLink}>
          <span className={styles.quickLinkIcon}>
            <Calendar size={16} />
          </span>
          Мероприятия
          <span className={styles.quickLinkSub}>записаться</span>
        </Link>
        <Link to="/shop" className={styles.quickLink}>
          <span className={styles.quickLinkIcon}>
            <ShoppingBag size={16} />
          </span>
          Магазин
          <span className={styles.quickLinkSub}>обменять баллы</span>
        </Link>
        <Link to="/profile?tab=points" className={styles.quickLink}>
          <span className={styles.quickLinkIcon}>
            <Receipt size={16} />
          </span>
          История операций
          <span className={styles.quickLinkSub}>
            {formatPoints(totalPoints)} {pluralizePoints(totalPoints)}
          </span>
        </Link>
        <Link to="/levels" className={styles.quickLink}>
          <span className={styles.quickLinkIcon}>
            <Trophy size={16} />
          </span>
          Правила программы
          <span className={styles.quickLinkSub}>как начисляются баллы</span>
        </Link>
      </nav>

      {/* 5. ТИХИЙ НАМЁК «ДО СЛЕДУЮЩЕГО УРОВНЯ N» */}
      {nextLevelHint && (
        <div className={styles.nextLevelHint}>
          <span className={styles.nextLevelHintIcon}>
            <Sparkle size={16} />
          </span>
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
  );
};

export default OverviewTab;
