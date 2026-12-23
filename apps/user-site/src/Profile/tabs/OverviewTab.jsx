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
  isPhysEdEntry,
} from "./pointsUtils";
// Иконки — только функциональные: стрелки ссылок, Retry и знаки зоны
// «Требует внимания» (аудит профиля: обзор строится вокруг того, что
// ждёт реакции, а не вокруг витрины ссылок — паттерн 4.1).
import { ArrowRight, Bell, Retry, Users, Package } from "./icons";
import useTabEntrance from "./useTabEntrance";

/*
 * Вкладка «Обзор» — дашборд «требует внимания» (аудит профиля, P1,
 * паттерн 4.1).
 *
 * Сверху — зона «Требует внимания»: заявки в команды, ждущие моего
 * решения капитана; заказы, готовые к выдаче; непрочитанные уведомления.
 * Каждая строка — переход прямо в нужную вкладку; строка исчезает,
 * когда требование снято. Требований нет — честная строка «Всё спокойно»:
 * это тоже ответ на вопрос «что мне сделать сегодня».
 *
 * Ниже — лента фактов недели, билет на ближайшее мероприятие и лента
 * пяти последних операций со ссылкой «Вся история». Быстрые ссылки и
 * тихий намёк «до следующего уровня» УДАЛЕНЫ (аудит 5.2): ряд из четырёх
 * ссылок дублировал навигацию сайта — до семи переходов на другие
 * страницы, а намёк дублировал кольцо уровня в hero-карточке.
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
  const entranceRef = useTabEntrance();
  const { orders, teams, notificationsUnread } = useProfileData();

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
    // Баллы клуба: зачёт физкультуры (entryType='phys_ed_bonus') — отдельная
    // валюта (User.physEdBonus), в недельный факт клуба не входит.
    const weekPoints = weekItems.reduce(
      (sum, op) => sum + (isPhysEdEntry(op) ? 0 : Number(op.points || 0)),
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

  /* --- Зона «Требует внимания» (аудит профиля, P1, паттерн 4.1) ---
   * Данные уже есть в системе: заявки считаются для счётчика «Команд»,
   * готовые заказы — в фактах недели, непрочитанные — в колокольчике.
   * Обзор собирает их в одно место и отвечает на вопрос «что мне
   * сделать сегодня». */
  const attention = useMemo(() => {
    const teamPending = (teams || [])
      .filter((t) => t?.myMembership?.isCaptain)
      .reduce((sum, t) => sum + (Number(t?.pendingCount) || 0), 0);
    const list = [];
    if (teamPending > 0) {
      list.push({
        key: "teams",
        to: "/profile?tab=teams",
        icon: Users,
        text: `${teamPending} ${pluralizeRu(teamPending, "заявка", "заявки", "заявок")} в ${pluralizeRu(teamPending, "команду", "команды", "команд")} ждёт решения`,
      });
    }
    if (facts.ordersReady > 0) {
      list.push({
        key: "orders",
        to: "/profile?tab=orders",
        icon: Package,
        text: `${facts.ordersReady} ${pluralizeRu(facts.ordersReady, "заказ", "заказа", "заказов")} ${pluralizeRu(facts.ordersReady, "готов", "готова", "готовы")} к выдаче — заберите в клубе`,
      });
    }
    if (notificationsUnread > 0) {
      list.push({
        key: "notifications",
        to: "/profile?tab=notifications",
        icon: Bell,
        text: `${notificationsUnread} ${pluralizeRu(notificationsUnread, "непрочитанное", "непрочитанных", "непрочитанных")} ${pluralizeRu(notificationsUnread, "уведомление", "уведомления", "уведомлений")}`,
      });
    }
    return list;
  }, [teams, facts.ordersReady, notificationsUnread]);

  return (
    <div className={styles.overviewTab} ref={entranceRef}>
      {/* 1. ТРЕБУЕТ ВНИМАНИЯ — дашборд действий (аудит профиля, P1) */}
      <section className={styles.attentionPanel} aria-label="Требует внимания">
        <h2 className={styles.attentionTitle}>Требует внимания</h2>
        {attention.length > 0 ? (
          <ul className={styles.attentionList} role="list">
            {attention.map((row) => {
              const Icon = row.icon;
              return (
                <li key={row.key}>
                  <Link to={row.to} className={styles.attentionRow}>
                    <span className={styles.attentionIcon} aria-hidden="true">
                      <Icon size={18} />
                    </span>
                    <span className={styles.attentionText}>{row.text}</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className={styles.attentionCalm}>
            Всё спокойно: нет заявок в команды, готовых заказов и новых
            уведомлений.
          </p>
        )}
      </section>

      {/* 2. ЛЕНТА ФАКТОВ */}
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

      {/* 3. БЛИЖАЙШЕЕ МЕРОПРИЯТИЕ — БИЛЕТ */}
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
                  {nearestEvent.location}
                </span>
              )}
              <span className={styles.ticketMetaItem}>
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

      {/* 4. ЛЕНТА ПОСЛЕДНИХ ОПЕРАЦИЙ */}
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
              return (
                <li key={item.id} className={styles.recentItem}>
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
    </div>
  );
};

export default OverviewTab;
