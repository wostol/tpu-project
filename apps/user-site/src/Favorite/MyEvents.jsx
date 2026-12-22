import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { checkAuthAndRefresh } from "../auth/apiClient";
import { error as logError } from "../lib/logger";
import { friendlyError } from "../lib/apiErrors";
import { pluralizeRu } from "../lib/format";
import { pluralizePoints } from "../lib/plural";
import Dialog from "../components/ui/Dialog";
import { showToast } from "../components/ui/Toast";
import { useTabList } from "../lib/useTabList";
import { seasonOfDate } from "../Profile/tabs/trophySeasons";
import MyEventRow from "./MyEventRow";
// Общий концепт заголовка страницы: H1 + краткое описание (PageHead).
import PageHead from "../components/layout/PageHead";
import {
  CARD_STATES,
  deriveCard,
  eventStartsAt,
  fetchEventSnapshot,
  fetchMyRegistrations,
  reRegisterForEvent,
  unregisterFromEvent,
  withdrawTeamApplication,
} from "./myRegistrations";
import styles from "./MyEvents.module.css";

/**
 * «Мои мероприятия» — личный раздел управления обязательствами и история
 * участия. Источник списка — регистрации пользователя (EventRegistration),
 * а не каталог афиши (см. myRegistrations.js: контракт; гэпы Г-1…Г-4
 * закрыты бэкендом — история отмен, «квитанции» и сезон приходят в API).
 *
 * Структура (ТЗ §5): шапка → полоса «Ближайшее участие» (только при
 * активной записи) → табы «Активные N»/«Прошедшие N» → лёгкая панель
 * фильтров (состояние в URL) → список-строки с датой-рейкой слева и
 * статусом/действиями справа. Прошедшие группируются по сезонам, старые
 * сезоны свёрнуты. Новостей здесь НЕТ (D1 — они живут в афише).
 *
 * Сортировка фиксирована, без контрола: активные «сначала ближайшие»,
 * прошедшие «сначала недавние». Переключателя сетка/список нет.
 */

const TABS = [
  { key: "active", label: "Активные" },
  { key: "past", label: "Прошедшие" },
];

/** Начальный размер списка и шаг «Показать ещё» (§8: 5–6 строк). */
const PAGE_SIZE = 6;

const ROLES = [
  { key: "participant", label: "Участник" },
  { key: "fan", label: "Болельщик" },
  { key: "captain", label: "Капитан" },
];

const RESULTS = [
  { key: "winner", label: "Победы" },
  { key: "prize", label: "Призовые" },
];

/** Необязательные быстрые причины отписки (§7; в схеме cancelReason nullable). */
const CANCEL_REASONS = ["Не смогу прийти", "Травма", "Наложение по времени"];

const seasonTitle = (season) =>
  season
    ? season.kind === "autumn"
      ? `Осенний сезон ${season.year}/${String((season.year + 1) % 100).padStart(2, "0")}`
      : `Весенний сезон ${season.year}`
    : "";

const sr = (n) => n.toLocaleString("ru-RU");

function MyEvents() {
  const navigate = useNavigate();
  const h1Id = useId();
  const nearestId = useId();
  const listRef = useRef(null);

  /* ── Данные ─────────────────────────────────────────────────────────── */
  const [data, setData] = useState({ loading: true, error: null, cards: [] });
  const [now, setNow] = useState(() => Date.now());

  // «Идёт сейчас» и grace-период текут со временем — перевычисляем раз в минуту.
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const load = useCallback(async ({ quiet = false } = {}) => {
    setData((prev) =>
      quiet ? { ...prev, loading: false } : { ...prev, loading: true },
    );
    try {
      await checkAuthAndRefresh();
      const { cards } = await fetchMyRegistrations();
      setData({ loading: false, error: null, cards });
    } catch (e) {
      logError("[MyEvents] загрузка регистраций:", e);
      setData((prev) => ({
        ...prev,
        loading: false,
        error: friendlyError(e, "Не удалось загрузить ваши мероприятия."),
        cards: [],
      }));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /* ── Состояние в URL (§5.4) ─────────────────────────────────────────── */
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") === "past" ? "past" : "active";
  const sport = searchParams.get("sport");
  const role = ROLES.some((r) => r.key === searchParams.get("role"))
    ? searchParams.get("role")
    : null;
  const result = RESULTS.some((r) => r.key === searchParams.get("result"))
    ? searchParams.get("result")
    : null;
  const season = searchParams.get("season");
  const q = searchParams.get("q") ?? "";

  const setParam = useCallback(
    (key, value) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (value == null || value === "") next.delete(key);
          else next.set(key, value);
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const resetFilters = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams();
        const t = prev.get("tab");
        if (t === "past") next.set("tab", "past");
        return next;
      },
      { replace: true },
    );
  }, [setSearchParams]);

  // Поиск: локальный ввод → URL с дебаунсом (страница не дёргается на клавише).
  const [query, setQuery] = useState(q);
  useEffect(() => {
    const t = setTimeout(() => {
      if (query !== q) setParam("q", query || null);
    }, 300);
    return () => clearTimeout(t);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── Производные строки (состояния текут со временем — на каждом рендере) */
  const rows = useMemo(
    () => data.cards.map((card) => ({ card, d: deriveCard(card, now) })),
    [data.cards, now],
  );

  const counts = useMemo(
    () => ({
      active: rows.filter((r) => r.d.tab === "active").length,
      past: rows.filter((r) => r.d.tab === "past").length,
    }),
    [rows],
  );

  const tabRows = useMemo(
    () => rows.filter((r) => r.d.tab === tab),
    [rows, tab],
  );

  const matches = useCallback(
    (r) => {
      const { card, d } = r;
      if (sport && card.event.sport?.code !== sport) return false;
      if (role === "captain" && !d.isCaptain) return false;
      if (
        role === "participant" &&
        (card.registration?.registrationType !== "participant" || d.isCaptain)
      )
        return false;
      if (role === "fan" && card.registration?.registrationType !== "fan")
        return false;
      if (result === "winner" && card.registration?.result !== "winner")
        return false;
      if (
        result === "prize" &&
        !["prize", "winner"].includes(card.registration?.result)
      )
        return false;
      if (season && card.seasonKey !== season) return false;
      if (q && !card.event.title.toLowerCase().includes(q.toLowerCase()))
        return false;
      return true;
    },
    [sport, role, result, season, q],
  );

  // Сортировка фиксирована (§5.4): активные «сначала ближайшие» (отменённые
  // организатором — вверху, свои отмены — в конце), прошедшие «сначала недавние».
  const filtered = useMemo(() => {
    const active = tabRows.filter(matches);
    if (tab === "active") {
      const rank = (s) =>
        s === CARD_STATES.EVENT_CANCELLED
          ? 0
          : s === CARD_STATES.USER_CANCELLED_FUTURE
            ? 2
            : 1;
      return [...active].sort(
        (a, b) =>
          rank(a.d.state) - rank(b.d.state) ||
          eventStartsAt(a.card.event) - eventStartsAt(b.card.event),
      );
    }
    return [...active].sort(
      (a, b) => eventStartsAt(b.card.event) - eventStartsAt(a.card.event),
    );
  }, [tabRows, tab, matches]);

  // Доступные значения фильтров — из реальных данных, не выдуманные.
  const sportOptions = useMemo(() => {
    const map = new Map();
    for (const r of tabRows) {
      const s = r.card.event.sport;
      if (s?.code && !map.has(s.code)) map.set(s.code, s.name);
    }
    return Array.from(map, ([code, name]) => ({ code, name }));
  }, [tabRows]);

  const seasonOptions = useMemo(() => {
    const set = new Map();
    for (const r of tabRows) {
      if (r.d.tab !== "past" || !r.card.seasonKey) continue;
      const s = seasonOfDate(r.card.event.startDate);
      if (s && !set.has(s.key)) set.set(s.key, seasonTitle(s));
    }
    return Array.from(set, ([key, title]) => ({ key, title }));
  }, [tabRows]);

  /* ── Пейджер «Показать ещё» (§5.5) ──────────────────────────────────── */
  const [visible, setVisible] = useState(PAGE_SIZE);
  useEffect(() => setVisible(PAGE_SIZE), [tab, sport, role, result, season, q]);

  /* ── Сезонная группировка прошедших (§5.5) ───────────────────────────── */
  // Старые сезоны свёрнуты по умолчанию в строку-заголовок со счётчиком;
  // текущий раскрыт. Явное действие пользователя («Развернуть») хранится
  // в toggled и переворачивает дефолт — синхронизировать с приходом данных
  // не нужно (данные грузятся после первого рендера).
  const currentSeasonKey = useMemo(
    () => seasonOfDate(new Date(now))?.key,
    [now],
  );
  const [toggled, setToggled] = useState(() => new Set());
  const isSeasonCollapsed = useCallback(
    (key) =>
      toggled.has(key) ? key === currentSeasonKey : key !== currentSeasonKey,
    [toggled, currentSeasonKey],
  );
  const toggleSeason = useCallback((key) => {
    setToggled((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const groups = useMemo(() => {
    if (tab !== "past") return null;
    const visibleRows = filtered.slice(0, visible);
    const bySeason = new Map();
    for (const r of visibleRows) {
      const key = r.card.seasonKey ?? "none";
      if (!bySeason.has(key)) bySeason.set(key, []);
      bySeason.get(key).push(r);
    }
    return Array.from(bySeason.entries());
  }, [filtered, visible, tab]);

  const totalInSeason = useCallback(
    (key) =>
      filtered.filter((r) => (r.card.seasonKey ?? "none") === key).length,
    [filtered],
  );

  /* ── Полоса «Ближайшее участие» (§5.2) ──────────────────────────────── */
  // Элемент шапки страницы: показывается на обеих вкладках, пока есть
  // активная запись (пустого героя без записей не рисуем).
  const nearest = useMemo(() => {
    const candidates = rows
      .filter(
        (r) =>
          r.d.tab === "active" &&
          (r.d.state === CARD_STATES.REGISTERED ||
            r.d.state === CARD_STATES.TEAM_PENDING),
      )
      .sort(
        (a, b) => eventStartsAt(a.card.event) - eventStartsAt(b.card.event),
      );
    return candidates[0] ?? null;
  }, [rows]);

  /* ── Сезонная сводка в шапке (§5.1, опционально) ─────────────────────── */
  const seasonSummary = useMemo(() => {
    const current = seasonOfDate(new Date(now));
    const inSeason = rows.filter((r) => r.card.seasonKey === current.key);
    const starts = inSeason.filter((r) =>
      ["registered", "attended"].includes(r.card.registration?.status),
    ).length;
    // Г-2 закрыт: pointsAwarded приходит из /events/my; «+X баллов»
    // показываем только когда данные есть — без отметки присутствия
    // начисления ещё нет (баллы — после attendance).
    const awarded = inSeason
      .map((r) => r.card.registration?.pointsAwarded)
      .filter((n) => n != null);
    const points = awarded.length ? awarded.reduce((a, b) => a + b, 0) : null;
    if (!starts) return null;
    return { title: seasonTitle(current), starts, points };
  }, [rows, now]);

  /* ── Действия (§7) и диалоги ────────────────────────────────────────── */
  const [busyEventId, setBusyEventId] = useState(null);
  const [confirmState, setConfirmState] = useState(null); // { card, mode, reason }
  const [captainCard, setCaptainCard] = useState(null);
  const [confirmError, setConfirmError] = useState(null);

  const focusAfterRemoval = useCallback((card) => {
    const el = listRef.current?.querySelector(`[data-event="${card.eventId}"]`);
    if (el && listRef.current) {
      listRef.current.dataset.pendingFocus = String(
        el.getAttribute("data-row-index") ?? "0",
      );
    }
  }, []);

  const applyFocus = useCallback(() => {
    const pending = listRef.current?.dataset.pendingFocus;
    if (!listRef.current || pending == null) return;
    delete listRef.current.dataset.pendingFocus;
    const rowsEls = listRef.current.querySelectorAll("[data-row-index]");
    const target =
      rowsEls[Math.min(Number(pending), rowsEls.length - 1)] ?? rowsEls[0];
    (target?.querySelector(`.${styles.titleLink}`) ?? target)?.focus?.();
  }, []);

  useEffect(() => {
    if (!data.loading) applyFocus();
  }, [data, applyFocus]);

  const refreshQuiet = useCallback(
    async (removedCard) => {
      if (removedCard) focusAfterRemoval(removedCard);
      await load({ quiet: true });
    },
    [load, focusAfterRemoval],
  );

  /** Матрица undo/confirm (§7): обычная — сразу и тост с «Вернуть». */
  const doUnsubscribe = useCallback(
    async (card, reason = null) => {
      const title = card.event.title;
      setBusyEventId(card.eventId);
      try {
        await unregisterFromEvent(card.eventId, reason);
        showToast({
          tone: "success",
          title: `Вы отписались от «${title}»`,
          actionLabel: "Вернуть",
          onAction: async () => {
            try {
              await reRegisterForEvent(
                card.eventId,
                card.registration?.registrationType ?? "participant",
              );
              showToast({
                tone: "success",
                title: `Запись на «${title}» возвращена`,
              });
              await refreshQuiet(null);
            } catch (e) {
              showToast({
                tone: "error",
                title: "Не удалось вернуть запись",
                message: friendlyError(
                  e,
                  "Приём может быть уже закрыт — проверьте афишу.",
                ),
              });
            }
          },
        });
        // Г-1 закрыт: после отписки строка остаётся историей — карточка
        // переезжает в группу «Отменённые записи» (низ «Активных»);
        // тост «Вернуть» и афиша — альтернативные пути повторной записи.
        await refreshQuiet(card);
      } catch (e) {
        showToast({
          tone: "error",
          title: "Не удалось отписаться",
          message: friendlyError(e),
        });
        await refreshQuiet(null);
      } finally {
        setBusyEventId(null);
      }
    },
    [refreshQuiet],
  );

  /**
   * Клик «Отписаться»: тихий предполётный снимок /events/:id (счётчики) —
   * матрица §7 решается по свежим данным, «почти заполнено» не выдумываем.
   */
  const onUnsubscribe = useCallback(
    async (card) => {
      const d = deriveCard(card, Date.now());
      if (!d.canCancel) {
        showToast({
          tone: "info",
          title: "Отписка уже недоступна — список обновлён",
        });
        await refreshQuiet(null);
        return;
      }
      // Капитан не может молча отписаться (Team.captainId RESTRICT,
      // переназначение — организатор): «Отписаться» ведёт в диалог.
      if (d.isCaptain) {
        setCaptainCard(card);
        return;
      }
      setBusyEventId(card.eventId);
      try {
        const snap = await fetchEventSnapshot(card.eventId);
        const seatsLeft =
          snap.maxParticipants && snap.currentParticipants != null
            ? snap.maxParticipants - snap.currentParticipants
            : null;
        const teamMember = snap.myTeam?.status === "approved";
        if (teamMember || (seatsLeft != null && seatsLeft <= 3)) {
          setConfirmState({
            card,
            mode: teamMember ? "team" : "seats",
            reason: null,
          });
        } else {
          await doUnsubscribe(card, null);
        }
      } catch (e) {
        // Предполёт не удался — не блокируем отписку, но и не решаем
        // матрицу вслепую: честная ошибка.
        showToast({
          tone: "error",
          title: "Не удалось проверить запись",
          message: friendlyError(e, "Попробуйте ещё раз."),
        });
      } finally {
        setBusyEventId(null);
      }
    },
    [doUnsubscribe, refreshQuiet],
  );

  const onConfirmUnsubscribe = useCallback(async () => {
    if (!confirmState) return;
    const { card, reason } = confirmState;
    setConfirmError(null);
    setBusyEventId(card.eventId);
    try {
      await unregisterFromEvent(card.eventId, reason);
      setConfirmState(null);
      showToast({
        tone: "success",
        title: `Вы отписались от «${card.event.title}»`,
        actionLabel: "Вернуть",
        onAction: async () => {
          try {
            await reRegisterForEvent(
              card.eventId,
              card.registration?.registrationType ?? "participant",
            );
            showToast({
              tone: "success",
              title: `Запись на «${card.event.title}» возвращена`,
            });
            await refreshQuiet(null);
          } catch (e) {
            showToast({
              tone: "error",
              title: "Не удалось вернуть запись",
              message: friendlyError(
                e,
                "Приём может быть уже закрыт — проверьте афишу.",
              ),
            });
          }
        },
      });
      await refreshQuiet(card);
    } catch (e) {
      setConfirmError(
        friendlyError(e, "Не удалось отписаться. Попробуйте ещё раз."),
      );
    } finally {
      setBusyEventId(null);
    }
  }, [confirmState, refreshQuiet]);

  /** Повторная запись (D6): отменённая строка + приём открыт. */
  const onReRegister = useCallback(
    async (card) => {
      setBusyEventId(card.eventId);
      try {
        await reRegisterForEvent(
          card.eventId,
          card.registration?.registrationType ?? "participant",
        );
        showToast({
          tone: "success",
          title: `Вы снова записаны на «${card.event.title}»`,
        });
        await refreshQuiet(null);
      } catch (e) {
        showToast({
          tone: "error",
          title: "Записаться не удалось",
          message: friendlyError(
            e,
            "Приём может быть закрыт или места заняты.",
          ),
        });
      } finally {
        setBusyEventId(null);
      }
    },
    [refreshQuiet],
  );

  /** Отзыв заявки в команду: TeamMember → left, карточка уходит. */
  const onWithdraw = useCallback(
    async (card) => {
      if (!card.team?.id) return;
      setBusyEventId(card.eventId);
      try {
        await withdrawTeamApplication(card.team.id);
        showToast({
          tone: "success",
          title: `Заявка в «${card.team.name}» отозвана`,
        });
        await refreshQuiet(card);
      } catch (e) {
        showToast({
          tone: "error",
          title: "Не удалось отозвать заявку",
          message: friendlyError(e),
        });
      } finally {
        setBusyEventId(null);
      }
    },
    [refreshQuiet],
  );

  /* ── Табы (WAI-ARIA Tabs, хук общий с афишей/профилем) ───────────────── */
  const activateTab = useCallback(
    (key) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (key === "past") next.set("tab", "past");
          else next.delete("tab");
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const tabs = useTabList({
    keys: TABS.map((t) => t.key),
    activeKey: tab,
    onActivate: activateTab,
    label: "Списки моих мероприятий",
  });

  /* ── Рендер состояний (§11) ─────────────────────────────────────────── */
  const showSkeleton = data.loading && data.cards.length === 0;
  const hasAny = rows.length > 0;
  const hasFilters = Boolean(sport || role || result || season || q);
  const emptyFiltered = hasAny && filtered.length === 0;

  const renderEmpty = (which) => {
    if (which === "filtered") {
      return (
        <div className={styles.statePanel}>
          <h3 className={styles.stateTitle}>Ничего не найдено</h3>
          <p className={styles.stateText}>
            Ни одно мероприятие не подходит под выбранные фильтры.
          </p>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSecondary}`}
            onClick={resetFilters}
          >
            Сбросить фильтры
          </button>
        </div>
      );
    }
    const isPast = which === "past";
    return (
      <div className={styles.statePanel}>
        <h3 className={styles.stateTitle}>
          {isPast
            ? "Здесь появится история участия"
            : "Вы пока никуда не записаны"}
        </h3>
        <p className={styles.stateText}>
          {isPast
            ? "Завершённые мероприятия, результаты и начисленные баллы соберутся здесь."
            : "Выберите мероприятие в афише — запись появится в этом разделе."}
        </p>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnSecondary}`}
          onClick={() => navigate("/events")}
        >
          Смотреть афишу
        </button>
      </div>
    );
  };

  const renderRow = (r, i) => (
    <MyEventRow
      key={r.card.key}
      card={r.card}
      now={now}
      rowIndex={i}
      busyEventId={busyEventId}
      onUnsubscribe={onUnsubscribe}
      onReRegister={onReRegister}
      onWithdraw={onWithdraw}
    />
  );

  const renderList = () => {
    if (tab === "active") {
      const main = filtered.filter(
        (r) => r.d.state !== CARD_STATES.USER_CANCELLED_FUTURE,
      );
      const cancelled = filtered.filter(
        (r) => r.d.state === CARD_STATES.USER_CANCELLED_FUTURE,
      );
      const visibleMain = main.slice(0, visible);
      return (
        <>
          <ul className={styles.list} role="list">
            {visibleMain.map(renderRow)}
          </ul>
          {main.length > visibleMain.length && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary} ${styles.moreBtn}`}
              onClick={() => setVisible((v) => v + PAGE_SIZE)}
            >
              Показать ещё · {sr(main.length - visibleMain.length)}
            </button>
          )}
          {cancelled.length > 0 && (
            <section
              className={styles.cancelledGroup}
              aria-labelledby="cancelled-heading"
            >
              <h2 className={styles.groupTitle} id="cancelled-heading">
                Отменённые записи
              </h2>
              <ul className={styles.list} role="list">
                {cancelled.map(renderRow)}
              </ul>
            </section>
          )}
        </>
      );
    }

    // Прошедшие: группировка по сезонам, старые свёрнуты (§5.5).
    return (
      <div className={styles.seasonsWrap}>
        {groups.map(([key, groupRows]) => {
          const isCollapsed = isSeasonCollapsed(key);
          return (
            <section
              key={key}
              className={styles.seasonGroup}
              aria-labelledby={`season-${key}`}
            >
              <div className={styles.seasonHead}>
                <h2 className={styles.groupTitle} id={`season-${key}`}>
                  {seasonTitle(seasonOfDate(groupRows[0].card.event.startDate))}
                </h2>
                <span className={styles.groupCount}>
                  {sr(totalInSeason(key))}
                </span>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnGhost}`}
                  aria-expanded={!isCollapsed}
                  aria-controls={`season-panel-${key}`}
                  onClick={() => toggleSeason(key)}
                >
                  {isCollapsed ? "Развернуть" : "Свернуть"}
                </button>
              </div>
              {!isCollapsed && (
                <ul
                  className={styles.list}
                  role="list"
                  id={`season-panel-${key}`}
                >
                  {groupRows.map(renderRow)}
                </ul>
              )}
            </section>
          );
        })}
        {filtered.length > visible && (
          <button
            type="button"
            className={`${styles.btn} ${styles.btnSecondary} ${styles.moreBtn}`}
            onClick={() => setVisible((v) => v + PAGE_SIZE)}
          >
            Показать ещё · {sr(filtered.length - visible)}
          </button>
        )}
      </div>
    );
  };

  /* ── Рендер ─────────────────────────────────────────────────────────── */
  const confirmCard = confirmState?.card;
  const confirmMode = confirmState?.mode;

  return (
    <section className={styles.page} aria-labelledby={h1Id}>
      {/* Заголовок страницы — общий концепт PageHead: «Мои мероприятия» +
          краткое описание; id — цель aria-labelledby. */}
      <PageHead
        title="Мои мероприятия"
        lead="Ваши записи, команды и история участия"
        id={h1Id}
      />

      {/* Live-регион счётчиков (§9): полный контекстный текст. */}
      <span role="status" aria-live="polite" className={styles.srOnly}>
        {`В списке ${sr(counts.active)} активных и ${sr(counts.past)} прошедших мероприятий`}
      </span>

      {seasonSummary && (
        <p className={styles.seasonSummary}>
          {`${seasonSummary.title}: ${sr(seasonSummary.starts)} ${pluralizeRu(
            seasonSummary.starts,
            "старт",
            "старта",
            "стартов",
          )}`}
          {seasonSummary.points != null &&
            ` · +${sr(seasonSummary.points)} ${pluralizePoints(seasonSummary.points)}`}
          {" · "}
          <Link to="/profile?tab=points" className={styles.inlineLink}>
            история баллов
          </Link>
        </p>
      )}

      {/* Полоса «Ближайшее участие» — только при активной записи (§5.2). */}
      {nearest && (
        <section className={styles.nearest} aria-labelledby={nearestId}>
          <p className={styles.nearestLabel} id={nearestId}>
            Ближайшее участие
          </p>
          <div className={styles.nearestBody}>
            <Link
              to={`/event/${nearest.card.eventId}`}
              className={styles.nearestTitle}
            >
              {nearest.card.event.title}
            </Link>
            <p className={styles.nearestMeta}>
              {new Date(nearest.card.event.startDate).toLocaleDateString(
                "ru-RU",
                {
                  day: "numeric",
                  month: "long",
                },
              )}
              {", "}
              {new Date(nearest.card.event.startDate).toLocaleTimeString(
                "ru-RU",
                {
                  hour: "2-digit",
                  minute: "2-digit",
                },
              )}
              {" · "}
              {nearest.card.team?.name
                ? `команда «${nearest.card.team.name}»`
                : nearest.d.state === CARD_STATES.TEAM_PENDING
                  ? "заявка на рассмотрении"
                  : "личная запись"}
              {" · "}
              {nearest.card.event.location}
            </p>
          </div>
          <Link
            to={`/event/${nearest.card.eventId}`}
            className={`${styles.btn} ${styles.btnSecondary}`}
          >
            Подробности
          </Link>
        </section>
      )}

      {/* Табы со счётчиками (tabular-nums) */}
      <div {...tabs.tablistProps} className={styles.tabs}>
        {TABS.map((t) => (
          <button
            key={t.key}
            {...tabs.tabProps(t.key)}
            className={`${styles.tab} ${tab === t.key ? styles.tabActive : ""}`}
          >
            {t.label}
            <span className={styles.tabCount}>{sr(counts[t.key])}</span>
          </button>
        ))}
      </div>

      {/* Лёгкая панель фильтров (§5.4) — только когда есть данные */}
      {hasAny && !showSkeleton && (
        <div className={styles.filters}>
          {sportOptions.length > 0 && (
            <div
              role="group"
              aria-label="Вид спорта"
              className={styles.chipRow}
            >
              {sportOptions.map((s) => (
                <button
                  key={s.code}
                  type="button"
                  className={`${styles.chip} ${sport === s.code ? styles.chipOn : ""}`}
                  aria-pressed={sport === s.code}
                  onClick={() =>
                    setParam("sport", sport === s.code ? null : s.code)
                  }
                >
                  {s.name}
                </button>
              ))}
            </div>
          )}
          <div role="group" aria-label="Роль" className={styles.chipRow}>
            {ROLES.map((r) => (
              <button
                key={r.key}
                type="button"
                className={`${styles.chip} ${role === r.key ? styles.chipOn : ""}`}
                aria-pressed={role === r.key}
                onClick={() => setParam("role", role === r.key ? null : r.key)}
              >
                {r.label}
              </button>
            ))}
          </div>
          {tab === "past" && seasonOptions.length > 0 && (
            <div role="group" aria-label="Сезон" className={styles.chipRow}>
              {seasonOptions.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  className={`${styles.chip} ${season === s.key ? styles.chipOn : ""}`}
                  aria-pressed={season === s.key}
                  onClick={() =>
                    setParam("season", season === s.key ? null : s.key)
                  }
                >
                  {s.title}
                </button>
              ))}
            </div>
          )}
          {tab === "past" && (
            <div role="group" aria-label="Результат" className={styles.chipRow}>
              {RESULTS.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  className={`${styles.chip} ${result === r.key ? styles.chipOn : ""}`}
                  aria-pressed={result === r.key}
                  onClick={() =>
                    setParam("result", result === r.key ? null : r.key)
                  }
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}
          {/* Поиск — только при длинном списке (>10 карточек, §5.4) */}
          {tabRows.length > 10 && (
            <div className={styles.search}>
              <label className={styles.searchLabel} htmlFor="my-events-q">
                Поиск по названию
              </label>
              <input
                id="my-events-q"
                type="search"
                className={styles.searchInput}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Начните вводить название"
                autoComplete="off"
              />
            </div>
          )}
          {/* Применённые фильтры — чипы с крестиком + «Сбросить» (§5.4) */}
          {hasFilters && (
            <div className={styles.applied} aria-label="Применённые фильтры">
              {sport && (
                <button
                  type="button"
                  className={styles.appliedChip}
                  aria-label={`Сбросить фильтр: вид спорта — ${sportOptions.find((s) => s.code === sport)?.name ?? sport}`}
                  onClick={() => setParam("sport", null)}
                >
                  {sportOptions.find((s) => s.code === sport)?.name ?? sport}
                  <span aria-hidden="true">×</span>
                </button>
              )}
              {role && (
                <button
                  type="button"
                  className={styles.appliedChip}
                  aria-label={`Сбросить фильтр: роль — ${ROLES.find((r) => r.key === role)?.label}`}
                  onClick={() => setParam("role", null)}
                >
                  {ROLES.find((r) => r.key === role)?.label}
                  <span aria-hidden="true">×</span>
                </button>
              )}
              {result && (
                <button
                  type="button"
                  className={styles.appliedChip}
                  aria-label={`Сбросить фильтр: результат — ${RESULTS.find((r) => r.key === result)?.label}`}
                  onClick={() => setParam("result", null)}
                >
                  {RESULTS.find((r) => r.key === result)?.label}
                  <span aria-hidden="true">×</span>
                </button>
              )}
              {season && (
                <button
                  type="button"
                  className={styles.appliedChip}
                  aria-label={`Сбросить фильтр: сезон — ${seasonOptions.find((s) => s.key === season)?.title ?? season}`}
                  onClick={() => setParam("season", null)}
                >
                  {seasonOptions.find((s) => s.key === season)?.title ?? season}
                  <span aria-hidden="true">×</span>
                </button>
              )}
              {q && (
                <button
                  type="button"
                  className={styles.appliedChip}
                  aria-label={`Сбросить поиск: ${q}`}
                  onClick={() => {
                    setQuery("");
                    setParam("q", null);
                  }}
                >
                  «{q}»<span aria-hidden="true">×</span>
                </button>
              )}
              <button
                type="button"
                className={styles.appliedReset}
                onClick={resetFilters}
              >
                Сбросить
              </button>
            </div>
          )}
        </div>
      )}

      {/* Панель списка */}
      <div {...tabs.tabpanelProps(tab)} className={styles.panel} ref={listRef}>
        {showSkeleton && (
          <ul className={styles.list} aria-hidden="true">
            {[...Array(5)].map((_, i) => (
              <li key={i} className={styles.skelRow}>
                <span className={`${styles.skel} ${styles.skelRail}`} />
                <span className={`${styles.skel} ${styles.skelCover}`} />
                <div className={styles.skelLines}>
                  <span className={`${styles.skel} ${styles.skelLine}`} />
                  <span className={`${styles.skel} ${styles.skelLineShort}`} />
                </div>
              </li>
            ))}
          </ul>
        )}

        {!showSkeleton && data.error && (
          <div className={styles.statePanel}>
            <h3 className={styles.stateTitle}>Ошибка загрузки</h3>
            <p className={styles.stateText}>{data.error}</p>
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => load()}
            >
              Повторить
            </button>
          </div>
        )}

        {!showSkeleton && !data.error && !hasAny && renderEmpty(tab)}
        {!showSkeleton &&
          !data.error &&
          emptyFiltered &&
          renderEmpty("filtered")}
        {!showSkeleton &&
          !data.error &&
          hasAny &&
          !emptyFiltered &&
          renderList()}
      </div>

      {/* Confirm «дорогой» отписки (§7): участники команд / последние места. */}
      <Dialog
        isOpen={Boolean(confirmState)}
        onClose={() => {
          setConfirmState(null);
          setConfirmError(null);
        }}
        title={
          confirmMode === "team"
            ? "Вы выходите и из состава команды"
            : "Место может быть занято"
        }
        size="confirm"
      >
        {confirmCard && (
          <div className={styles.confirmBody}>
            <p className={styles.confirmText}>
              {confirmMode === "team"
                ? `Отписка от «${confirmCard.event.title}» выводит вас и из состава команды «${confirmCard.team?.name}». Вернуться можно будет только через новую заявку.`
                : `На «${confirmCard.event.title}» осталось мало мест — после отписки ваше место может занять другой участник.`}
            </p>
            <p className={styles.confirmHint}>
              Причина не обязательна, но помогает организаторам:
            </p>
            <div
              role="group"
              aria-label="Причина отмены"
              className={styles.chipRow}
            >
              {CANCEL_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`${styles.chip} ${confirmState?.reason === r ? styles.chipOn : ""}`}
                  aria-pressed={confirmState?.reason === r}
                  onClick={() =>
                    setConfirmState((s) =>
                      s ? { ...s, reason: s.reason === r ? null : r } : s,
                    )
                  }
                >
                  {r}
                </button>
              ))}
            </div>
            {confirmError && (
              <p className={styles.confirmError} role="alert">
                {confirmError}
              </p>
            )}
            <div className={styles.confirmActions}>
              <button
                type="button"
                data-autofocus=""
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => {
                  setConfirmState(null);
                  setConfirmError(null);
                }}
              >
                Остаться
              </button>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnDangerSolid}`}
                disabled={busyEventId === confirmCard.eventId}
                onClick={onConfirmUnsubscribe}
              >
                {busyEventId === confirmCard.eventId && (
                  <span className={styles.spinner} aria-hidden="true" />
                )}
                Отписаться
              </button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Капитан не может молча отписаться (§7): диалог + организатор. */}
      <Dialog
        isOpen={Boolean(captainCard)}
        onClose={() => setCaptainCard(null)}
        title="Команда останется без капитана"
        size="confirm"
      >
        {captainCard && (
          <div className={styles.confirmBody}>
            <p className={styles.confirmText}>
              {`Вы капитан команды «${captainCard.team?.name ?? "события"}» на «${captainCard.event.title}». Молчаливая отписка оставит команду без капитана: переназначение капитана — действие организатора.`}
            </p>
            <p className={styles.confirmHint}>
              Напишите организатору — он переназначит капитана и снимет вас с
              события.
            </p>
            <div className={styles.confirmContacts}>
              {captainCard.event.contactEmail && (
                <a
                  href={`mailto:${captainCard.event.contactEmail}`}
                  className={`${styles.btn} ${styles.btnPrimary}`}
                >
                  Написать организатору
                </a>
              )}
              {captainCard.event.contactPhone && (
                <a
                  href={`tel:${captainCard.event.contactPhone}`}
                  className={`${styles.btn} ${styles.btnSecondary}`}
                >
                  {captainCard.event.contactPhone}
                </a>
              )}
            </div>
            <div className={styles.confirmActions}>
              <button
                type="button"
                data-autofocus=""
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={() => setCaptainCard(null)}
              >
                Остаться капитаном
              </button>
            </div>
          </div>
        )}
      </Dialog>
    </section>
  );
}

export default MyEvents;
