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
// Дизайн-система v4.1: общая заголовочная полоса страницы и общий
// сегмент-переключатель (DESIGN.md §5.0 — одинаковые жесты во всех углах).
import PageHead from "../components/layout/PageHead";
import SegmentedControl from "../components/ui/SegmentedControl";
import { seasonOfDate } from "../Profile/tabs/trophySeasons";
import MyEventRow from "./MyEventRow";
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
 * «Мои мероприятия» на компонентах дизайн-системы (DESIGN v4.1).
 *
 * Структура: заголовок страницы — общий PageHead (H1 40/44 → 28/36 +
 * lead + сводка сезона в meta-слоте) → полоса «Ближайшее участие» →
 * сегмент-переключатель «Активные N / Прошедшие N» — общий
 * SegmentedControl (variant="tabs", скользящий thumb, §7.2) → лёгкая
 * панель фильтров (чипы + применённые + поиск) → список карточек
 * (дата-рейка + свотч + тело + статус/действия).
 * Прошедшие группируются по сезонам: свёрнутый сезон — кнопка
 * «Показать сезон · N · +X баллов», раскрытый — 3 карточки и «Показать
 * ещё». Активные: основной список + группа «Отменённые записи» внизу.
 *
 * Ховер карточек — гейт §8: только цвет, только (hover:hover)+
 * (pointer:fine), 150ms cubic-bezier(.23,1,.32,1).
 *
 * Источник данных — регистрации пользователя (myRegistrations.js;
 * гэпы Г-1…Г-4 закрыты бэкендом). Новости здесь НЕТ (D1 — афиша).
 * Сортировка фиксирована: активные «сначала ближайшие», прошедшие
 * «сначала недавние». Переключателя сетка/список нет.
 */

const TABS = [
  { key: "active", label: "Активные" },
  { key: "past", label: "Прошедшие" },
];

/** Карточек в раскрытом сезоне + шаг «Показать ещё» (§8: 3 + ещё). */
const PER_PAGE = 3;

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

/** Обратный отсчёт до старта (референс): «Через 2 дн.» / «Через 5 ч. 20 мин.». */
const countDownText = (startMs) => {
  const diff = startMs - Date.now();
  if (diff <= 0) return "Идёт сейчас";
  const h = Math.floor(diff / 3_600_000);
  const m = Math.floor((diff % 3_600_000) / 60_000);
  if (h >= 48) return `Через ${Math.floor(h / 24)} дн.`;
  if (h >= 1) return `Через ${h} ч. ${String(m).padStart(2, "0")} мин.`;
  return `Через ${m} мин.`;
};

function MyEvents() {
  const navigate = useNavigate();
  const h1Id = useId();
  const nearestId = useId();
  const listRef = useRef(null);

  /* ── Данные ─────────────────────────────────────────────────────── */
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

  /* ── Состояние в URL (§5.4) ─────────────────────────────────────── */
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

  /* ── Раскрытие сезонов (§5.5): текущий открыт, старые свёрнуты ────── */
  const currentSeasonKey = useMemo(
    () => seasonOfDate(new Date(now))?.key,
    [now],
  );
  const [toggled, setToggled] = useState(() => new Set());
  const [shown, setShown] = useState({});
  useEffect(() => setShown({}), [tab, sport, role, result, season, q]);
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

  const seasonGroups = useMemo(() => {
    if (tab !== "past") return [];
    const bySeason = new Map();
    for (const r of filtered) {
      const key = r.card.seasonKey ?? "none";
      if (!bySeason.has(key)) bySeason.set(key, []);
      bySeason.get(key).push(r);
    }
    return Array.from(bySeason.entries());
  }, [filtered, tab]);

  /** Сумма начисленных баллов сезона — для кнопки свёрнутого сезона. */
  const seasonPoints = useCallback(
    (key) =>
      filtered
        .filter(
          (r) =>
            (r.card.seasonKey ?? "none") === key &&
            r.card.registration?.pointsAwarded != null,
        )
        .reduce((sum, r) => sum + (r.card.registration?.pointsAwarded ?? 0), 0),
    [filtered],
  );

  /* ── Полоса «Ближайшее участие» (§5.2) ────────────────────────────── */
  const nearest = useMemo(() => {
    const candidates = rows
      .filter(
        (r) =>
          r.d.tab === "active" &&
          (r.d.state === CARD_STATES.REGISTERED ||
            r.d.state === CARD_STATES.ONGOING ||
            r.d.state === CARD_STATES.TEAM_PENDING),
      )
      .sort(
        (a, b) => eventStartsAt(a.card.event) - eventStartsAt(b.card.event),
      );
    return candidates[0] ?? null;
  }, [rows]);

  /* ── Сезонная сводка в шапке (§5.1, опционально) ──────────────────── */
  const seasonSummary = useMemo(() => {
    const current = seasonOfDate(new Date(now));
    const inSeason = rows.filter((r) => r.card.seasonKey === current.key);
    const starts = inSeason.filter((r) =>
      ["registered", "attended"].includes(r.card.registration?.status),
    ).length;
    const awarded = inSeason
      .map((r) => r.card.registration?.pointsAwarded)
      .filter((n) => n != null);
    const points = awarded.length ? awarded.reduce((a, b) => a + b, 0) : null;
    if (!starts) return null;
    return { title: seasonTitle(current), starts, points };
  }, [rows, now]);

  /* ── Действия (§7) и диалоги ─────────────────────────────────────── */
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

  /* ── Табы: общий SegmentedControl (variant="tabs", §7.2) ────────────
     Клавиатура (←/→/Home/End, roving tabindex) — внутри компонента;
     смена вкладки пишет ?tab= в URL (состояние в адресе, §5.4). */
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

  /* ── Рендер состояний (§11) ──────────────────────────────────────── */
  const showSkeleton = data.loading && data.cards.length === 0;
  const hasAny = rows.length > 0;
  const hasFilters = Boolean(sport || role || result || season || q);
  const emptyFiltered = hasAny && filtered.length === 0;

  /* Пустое состояние вкладки: без фильтров «сбрасывать» нечего. */
  const renderTabEmpty = () => (
    <div className={styles.statePanel}>
      <h3 className={styles.stateTitle}>
        {tab === "past"
          ? "Здесь появится история участия"
          : "Вы пока никуда не записаны"}
      </h3>
      <p className={styles.stateText}>
        {tab === "past"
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
      return (
        <>
          <ul className={styles.list} role="list">
            {main.map(renderRow)}
          </ul>
          {cancelled.length > 0 && (
            <>
              <div className={styles.dividerGroup}>
                <span>Отменённые записи</span>
                <span className={styles.num}>
                  {sr(cancelled.length)}{" "}
                  {pluralizeRu(
                    cancelled.length,
                    "событие",
                    "события",
                    "событий",
                  )}
                </span>
              </div>
              <ul className={styles.list} role="list">
                {cancelled.map(renderRow)}
              </ul>
            </>
          )}
        </>
      );
    }

    // Прошедшие: группировка по сезонам, старые свёрнуты (§5.5);
    // раскрытый сезон — 3 карточки и «Показать ещё R» (§8).
    return (
      <div className={styles.seasonsWrap}>
        {seasonGroups.map(([key, groupRows]) => {
          const collapsed = isSeasonCollapsed(key);
          const title = seasonTitle(
            seasonOfDate(groupRows[0].card.event.startDate),
          );
          const visibleCount = shown[key] ?? PER_PAGE;
          const visibleRows = groupRows.slice(0, visibleCount);
          const rest = groupRows.length - visibleRows.length;
          const points = seasonPoints(key);
          return (
            <section
              key={key}
              className={styles.group}
              aria-labelledby={`season-${key}`}
            >
              <div className={styles.groupHead}>
                <h2 className={styles.groupTitle} id={`season-${key}`}>
                  {title}
                </h2>
                <span className={styles.groupCount}>
                  {sr(groupRows.length)}{" "}
                  {pluralizeRu(
                    groupRows.length,
                    "событие",
                    "события",
                    "событий",
                  )}
                </span>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnGhost} ${styles.btnSm}`}
                  aria-expanded={!collapsed}
                  aria-controls={`season-panel-${key}`}
                  onClick={() => toggleSeason(key)}
                >
                  {collapsed ? "Показать сезон" : "Свернуть"}
                </button>
              </div>
              {collapsed ? (
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  onClick={() => toggleSeason(key)}
                >
                  Показать сезон · {sr(groupRows.length)}{" "}
                  {pluralizeRu(
                    groupRows.length,
                    "событие",
                    "события",
                    "событий",
                  )}
                  {points > 0 && ` · +${sr(points)} ${pluralizePoints(points)}`}
                </button>
              ) : (
                <>
                  <ul
                    className={styles.list}
                    role="list"
                    id={`season-panel-${key}`}
                  >
                    {visibleRows.map(renderRow)}
                  </ul>
                  {rest > 0 && (
                    <div className={styles.showMore}>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnSecondary}`}
                        onClick={() =>
                          setShown((s) => ({
                            ...s,
                            [key]: (s[key] ?? PER_PAGE) + PER_PAGE,
                          }))
                        }
                      >
                        Показать ещё {sr(rest)}
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          );
        })}
      </div>
    );
  };

  /* Содержимое активной панели: скелетон → ошибка → пустые → список.
     Рендерится только в активный tabpanel; скрытая панель — hidden. */
  const renderPanelContent = () => (
    <>
      {showSkeleton && (
        <ul className={styles.list} aria-hidden="true">
          {[...Array(3)].map((_, i) => (
            <li key={i} className={styles.skelCard} />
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

      {/* Пустая вкладка: нет данных ИЛИ нет строк без фильтров — обычное
          пустое состояние (не «Ничего не найдено» — сбрасывать нечего). */}
      {!showSkeleton && !data.error && !hasAny && renderTabEmpty()}
      {!showSkeleton &&
        !data.error &&
        hasAny &&
        filtered.length === 0 &&
        !hasFilters &&
        renderTabEmpty()}

      {/* Пусто ИЗ-ЗА ФИЛЬТРОВ — «Ничего не найдено» + сброс. */}
      {!showSkeleton && !data.error && emptyFiltered && hasFilters && (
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
      )}

      {!showSkeleton && !data.error && hasAny && !emptyFiltered && renderList()}
    </>
  );

  /* ── Рендер ───────────────────────────────────────────────────────── */
  const confirmCard = confirmState?.card;
  const confirmMode = confirmState?.mode;

  const nearestStart = nearest ? new Date(nearest.card.event.startDate) : null;

  return (
    <section className={`${styles.page} page-myevents`} aria-labelledby={h1Id}>
      {/* Канва banding §2.1 (паттерн ShopPage): маркер page-myevents
          выпускает страницу из .container-page (App.css :has), .page
          красит ground на всю ширину окна, .pageContent держит метрики
          контейнера шапки. PageHead — открытая полоса на этой канве. */}
      <div className={styles.pageContent}>
        {/* Заголовок страницы — общий PageHead (DESIGN v4.0): H1 40/44
            (28/36 на телефоне), lead, hairline снизу. Сводка сезона —
            live-строка с tabular-nums — в meta-слоте полосы. */}
        <PageHead
          title="Мои мероприятия"
          lead="Ваши записи, команды и история участия"
          meta={
            seasonSummary ? (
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
            ) : null
          }
          id={h1Id}
        />

        {/* Live-регион счётчиков (§9): полный контекстный текст. */}
        <span role="status" aria-live="polite" className={styles.srOnly}>
          {`В списке ${sr(counts.active)} активных и ${sr(counts.past)} прошедших мероприятий`}
        </span>

        {/* Полоса «Ближайшее участие» — только при активной записи (§5.2). */}
        {nearest && (
          <section className={styles.nearest} aria-labelledby={nearestId}>
            <div className={styles.nearestCard}>
              <div className={styles.nearestMain}>
                <p className={styles.nearestLabel} id={nearestId}>
                  Ближайшее участие
                </p>
                <h2 className={styles.nearestTitle}>
                  <Link
                    to={`/event/${nearest.card.eventId}`}
                    className={styles.nearestTitleLink}
                  >
                    {nearest.card.event.title}
                  </Link>
                </h2>
                <p className={styles.nearestMeta}>
                  {nearestStart.toLocaleDateString("ru-RU", {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                  })}
                  {", "}
                  {nearestStart.toLocaleTimeString("ru-RU", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {" · "}
                  {nearest.card.event.location}
                </p>
              </div>
              <div className={styles.nearestRight}>
                <p className={styles.nearestCount}>
                  {countDownText(+nearestStart)}
                </p>
                <p className={styles.nearestRole}>
                  {nearest.card.registration?.registrationType === "fan"
                    ? "Болельщик"
                    : "Участник"}
                  {nearest.card.team?.name
                    ? ` · команда «${nearest.card.team.name}»`
                    : nearest.d.state === CARD_STATES.TEAM_PENDING
                      ? " · заявка на рассмотрении"
                      : ""}
                </p>
              </div>
              <div className={styles.nearestActions}>
                <Link
                  to={`/event/${nearest.card.eventId}`}
                  className={`${styles.btn} ${styles.btnSecondary}`}
                >
                  Подробности
                </Link>
                {nearest.d.canCancel && (
                  <button
                    type="button"
                    className={`${styles.btn} ${styles.btnDanger}`}
                    disabled={busyEventId === nearest.card.eventId}
                    onClick={() => onUnsubscribe(nearest.card)}
                  >
                    Отписаться
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Табы — общий SegmentedControl (variant="tabs", §7.2): трек-
            колодец, скользящий thumb, счётчики, ←/→/Home/End и roving
            tabindex — всё внутри компонента. block="mobile" растягивает
            трек на всю ширину телефона (как на афише). */}
        <SegmentedControl
          variant="tabs"
          label="Списки моих мероприятий"
          items={TABS.map((t) => ({
            key: t.key,
            label: t.label,
            count: counts[t.key],
            id: `my-events-tab-${t.key}`,
            ariaControls: `my-events-panel-${t.key}`,
          }))}
          value={tab}
          onChange={activateTab}
          block="mobile"
          className={styles.segment}
        />

        {/* Лёгкая панель фильтров (§5.4) — только когда есть данные */}
        {hasAny && !showSkeleton && (
          <div className={styles.filters}>
            {sportOptions.length > 0 && (
              <>
                <span className={styles.filtersLabel}>Вид спорта:</span>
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
              </>
            )}
            <span className={styles.filtersLabel}>Роль:</span>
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
            {tab === "past" && (
              <>
                <span className={styles.filtersLabel}>Результат:</span>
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
              </>
            )}
            {tab === "past" && seasonOptions.length > 0 && (
              <>
                <span className={styles.filtersLabel}>Сезон:</span>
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
              </>
            )}
          </div>
        )}

        {/* Применённые фильтры — чипы с крестиком + «Сбросить» (§5.4) */}
        {hasAny && !showSkeleton && hasFilters && (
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

        {/* Поиск — только при длинном списке (>10 карточек, §5.4) */}
        {hasAny && !showSkeleton && tabRows.length > 10 && (
          <div className={styles.search}>
            <label className={styles.srOnly} htmlFor="my-events-q">
              Поиск по названию
            </label>
            <input
              id="my-events-q"
              type="search"
              className={styles.searchInput}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по названию, например «баскетбол»"
              autoComplete="off"
            />
          </div>
        )}

        {/* Два tabpanel со стабильными id: aria-controls каждого сегмента
            указывает на существующую панель (§7.2, паттерн афиши).
            Контент — только в активной; скрытая — hidden. listRef держит
            активную панель (фокус-менеджмент после отписки). */}
        {TABS.map((t) => (
          <section
            key={t.key}
            id={`my-events-panel-${t.key}`}
            role="tabpanel"
            aria-labelledby={`my-events-tab-${t.key}`}
            hidden={tab !== t.key}
            className={styles.panel}
            ref={tab === t.key ? listRef : undefined}
          >
            {tab === t.key && renderPanelContent()}
          </section>
        ))}

        {/* Confirm «дорогой» отписки (§7): участники команд / последние места. */}
        <Dialog
          isOpen={Boolean(confirmState)}
          onClose={() => {
            setConfirmState(null);
            setConfirmError(null);
          }}
          title="Отписаться"
          size="confirm"
        >
          {confirmCard && (
            <div className={styles.confirmBody}>
              {confirmMode === "seats" && (
                <p className={styles.confirmText}>
                  На «{confirmCard.event.title}» осталось мало мест — после
                  отписки ваше место{" "}
                  <b className={styles.strong}>может быть занято</b>, вернуть
                  запись не получится.
                </p>
              )}
              {confirmMode === "team" && (
                <p className={styles.confirmText}>
                  Отписка от «{confirmCard.event.title}» выводит вас и из
                  состава команды «{confirmCard.team?.name}». Вернуться можно
                  будет только через новую заявку.
                </p>
              )}
              <p className={styles.confirmHint}>
                Причина не обязательна, но помогает организаторам:
              </p>
              <div
                role="group"
                aria-label="Причина отмены"
                className={styles.reasons}
              >
                {CANCEL_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    className={`${styles.chip} ${styles.reasonChip} ${confirmState?.reason === r ? styles.chipOn : ""}`}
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
                  Отмена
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
                Передача капитанства — действие организатора. Напишите нам, и
                заявку на перенос рассмотрят до старта:
              </p>
              <p className={styles.confirmContacts}>
                {captainCard.event.contactEmail && (
                  <a
                    href={`mailto:${captainCard.event.contactEmail}`}
                    className={styles.contactLink}
                  >
                    Написать организатору
                  </a>
                )}
                {captainCard.event.contactPhone && (
                  <a
                    href={`tel:${captainCard.event.contactPhone}`}
                    className={`${styles.contactLink} ${styles.num}`}
                  >
                    {captainCard.event.contactPhone}
                  </a>
                )}
              </p>
              <div className={styles.confirmActions}>
                <button
                  type="button"
                  data-autofocus=""
                  className={`${styles.btn} ${styles.btnSecondary}`}
                  onClick={() => setCaptainCard(null)}
                >
                  Остаться
                </button>
                {captainCard.event.contactEmail && (
                  <a
                    href={`mailto:${captainCard.event.contactEmail}`}
                    className={`${styles.btn} ${styles.btnPrimary}`}
                  >
                    Написать организатору
                  </a>
                )}
              </div>
            </div>
          )}
        </Dialog>
      </div>
    </section>
  );
}

export default MyEvents;
