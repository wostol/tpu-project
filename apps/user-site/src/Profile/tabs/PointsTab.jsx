import React, { useCallback, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import styles from "./PointsTab.module.css";
import PointsHistory from "./PointsHistory";
import { useProfileData } from "../ProfileDataContext";
import { apiRequest } from "../../auth/apiClient";
import {
  ToastContainer,
  useNotifications,
} from "../../components/ui/Notification";
import {
  buildPointsCsv,
  classifyEntry,
  formatPoints,
  makeOrderResolver,
  matchEntry,
  monthKey,
  monthKeyToLabel,
  pluralizePoints,
  pointsToLevelText,
  withRunningBalances,
} from "./pointsUtils";
import { Download, Search } from "./icons";

const TYPE_FILTERS = [
  { key: "all", label: "Все" },
  { key: "income", label: "Начисления" },
  { key: "expense", label: "Списания" },
];

const WALLET_OPTIONS = [
  { key: "all", label: "Все" },
  { key: "club", label: "Клуб" },
  { key: "physed", label: "Физ-ра" },
];

const pluralizeRu = (n, one, few, many) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
};

const operationsWord = (n) =>
  pluralizeRu(n, "операция", "операции", "операций");

const MONTH_VALUE_RE = /^\d{4}-\d{2}$/;

/*
 * Вкладка «Баллы» — финансовый журнал по аудиту (декабрь 2026).
 *
 * Уровень 0 — саммари баланса (§4): первичное «Доступно» 32/40 ink-12
 * tabular + вторичные метрики (заработано/потрачено за всё время,
 * уровень-чип identity + прогресс до следующей ступени, бонус физ-ры %,
 * в зачёте физ-ры за семестр). Цветных заливок на поверхности нет —
 * цвет живёт только у дельт ленджера (P0: зелёный уходит из вкладки
 * в ink-12/navy).
 *
 * Уровень 1 — тулбар: radiogroup типов со счётчиками (клавиатура
 * ←/→/Home/End), пресеты периода «Семестр / Месяц / Всё время», селект
 * месяца с видимым label, фильтр кошелька (Клуб / Физ-ра — два потока
 * одной ленты), поиск и «Экспорт CSV». Под тулбаром — live-строка
 * «Показано N операций за M» role=status.
 *
 * URL-состояние (§6): ?tab=points&type=&month=&wallet=&open= — фильтры
 * и раскрытые строки переживают reload, работают «назад» и шаринг.
 * Смена фильтров — push (история), раскрытие строк — replace (без
 * спама в истории).
 */

const PointsTab = () => {
  const {
    totalPoints,
    lifetimePoints,
    physEdBonus,
    physEdBonusSemester,
    semesterLabel,
    currentLevel,
    nextLevel,
    user,
    orders,
  } = useProfileData();

  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const [stats, setStats] = useState({
    all: 0,
    income: 0,
    expense: 0,
    months: [],
    visibleCount: 0,
  });
  const [exporting, setExporting] = useState(false);
  const { notifications, addNotification, removeNotification } =
    useNotifications();
  const radioRefs = useRef([]);

  /* --- URL-состояние: единственный источник правды для фильтров ----- */
  const rawType = searchParams.get("type");
  const filter = TYPE_FILTERS.some((f) => f.key === rawType) ? rawType : "all";
  const rawMonth = searchParams.get("month");
  const month =
    rawMonth === "semester" || MONTH_VALUE_RE.test(rawMonth || "")
      ? rawMonth
      : "all";
  const rawWallet = searchParams.get("wallet");
  const wallet = WALLET_OPTIONS.some((w) => w.key === rawWallet)
    ? rawWallet
    : "all";
  const expandedIds = useMemo(() => {
    const raw = searchParams.get("open");
    if (!raw) return new Set();
    return new Set(
      raw
        .split(",")
        .map((s) => Number(s))
        .filter((n) => Number.isFinite(n) && n > 0),
    );
  }, [searchParams]);

  const updateParams = useCallback(
    (patch, { replace = false } = {}) => {
      const next = new URLSearchParams(searchParams);
      let touched = false;
      Object.entries(patch).forEach(([k, v]) => {
        const absent = v === null || v === undefined || v === "";
        if (absent) {
          if (next.has(k)) {
            next.delete(k);
            touched = true;
          }
        } else if (next.get(k) !== String(v)) {
          next.set(k, String(v));
          touched = true;
        }
      });
      if (touched) setSearchParams(next, { replace });
    },
    [searchParams, setSearchParams],
  );

  const setType = useCallback(
    (key) => updateParams({ type: key === "all" ? null : key }),
    [updateParams],
  );
  const setMonth = useCallback(
    (value) => updateParams({ month: value === "all" ? null : value }),
    [updateParams],
  );
  const setWalletFilter = useCallback(
    (value) => updateParams({ wallet: value === "all" ? null : value }),
    [updateParams],
  );
  const setExpandedIds = useCallback(
    (ids) =>
      updateParams(
        { open: ids && ids.size > 0 ? [...ids].join(",") : null },
        { replace: true },
      ),
    [updateParams],
  );
  const resetFilters = useCallback(() => {
    updateParams({ type: null, month: null, wallet: null });
    setQuery("");
  }, [updateParams]);

  /* --- Саммари (§4 Уровень 0) ---------------------------------------- */
  // Потрачено за всё время: lifetimePoints не тратится (уровень), а
  // totalPoints = заработано − потрачено — значит разность и есть
  // суммарные списания магазина.
  const spentTotal = Math.max(lifetimePoints - totalPoints, 0);
  // B-016: приоритет — личный снимок процента из /profile/me.
  const bonusPercent =
    Number(user?.physEdBonusPercent) || Number(currentLevel?.bonusPercent) || 0;
  const levelColor = currentLevel?.color || "#003466";
  const levelProgress = nextLevel
    ? pointsToLevelText(
        Math.max(Number(nextLevel.minPoints) - lifetimePoints, 0),
        nextLevel.name,
      )
    : "Максимальный уровень";

  const handleStats = useCallback((next) => {
    setStats((prev) =>
      prev.all === next.all &&
      prev.income === next.income &&
      prev.expense === next.expense &&
      prev.visibleCount === next.visibleCount &&
      prev.months.length === next.months.length
        ? prev
        : next,
    );
  }, []);

  /* --- Radiogroup: клавиатура ←/→/Home/End (§7) ---------------------- */
  const onRadioKeyDown = (e) => {
    const idx = TYPE_FILTERS.findIndex((f) => f.key === filter);
    let next = -1;
    if (e.key === "ArrowRight") next = (idx + 1) % TYPE_FILTERS.length;
    else if (e.key === "ArrowLeft")
      next = (idx - 1 + TYPE_FILTERS.length) % TYPE_FILTERS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TYPE_FILTERS.length - 1;
    if (next >= 0) {
      e.preventDefault();
      setType(TYPE_FILTERS[next].key);
      requestAnimationFrame(() => radioRefs.current[next]?.focus());
    }
  };

  /* --- Экспорт CSV (§6/P2): догружаем ВСЕ страницы, применяем те же
   *     фильтры, что и в ленте, и отдаём файл с BOM и «;» для Excel --- */
  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      let all = [];
      let p = 1;
      for (;;) {
        const data = await apiRequest(`/profile/points?page=${p}&limit=50`);
        const batch = Array.isArray(data) ? data : (data?.items ?? []);
        const total = Array.isArray(data) ? null : Number(data?.total);
        all = all.concat(batch);
        if (batch.length === 0) break;
        if (total !== null && Number.isFinite(total) && all.length >= total)
          break;
        if (batch.length < 50) break;
        p += 1;
      }
      const resolveOrder = makeOrderResolver(orders);
      const rows = withRunningBalances(all, totalPoints, physEdBonus)
        .map((it) => ({ ...it, cls: classifyEntry(it, resolveOrder) }))
        .filter((it) => matchEntry(it, { filter, month, wallet, query }));
      if (rows.length === 0) {
        addNotification(
          "Нечего выгружать",
          "Под текущим фильтром нет ни одной операции.",
          { variant: "error" },
        );
        return;
      }
      const blob = new Blob([buildPointsCsv(rows)], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `istoriya-ballov-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      addNotification(
        "CSV готов",
        `Выгружено ${rows.length} ${operationsWord(rows.length)} с текущим фильтром.`,
      );
    } catch (err) {
      addNotification(
        "Не удалось выгрузить CSV",
        err?.message || "Проверьте подключение и попробуйте ещё раз.",
        { variant: "error" },
      );
    } finally {
      setExporting(false);
    }
  };

  /* --- Live-строка (§6): «Показано N операций за M» ------------------ */
  const periodLabel =
    month === "semester"
      ? "этот семестр"
      : month === "all"
        ? "всё время"
        : monthKeyToLabel(month) || "всё время";
  const walletLabel =
    wallet === "club" ? " · клуб" : wallet === "physed" ? " · физ-ра" : "";
  const currentMonthValue = monthKey(new Date());
  const presetActive =
    month === "semester"
      ? "semester"
      : month === "all"
        ? "all"
        : MONTH_VALUE_RE.test(month)
          ? "month"
          : null;

  return (
    <div className={styles.pointsTab}>
      {/* Уровень 0: саммари баланса */}
      <section className={styles.summary} aria-label="Сводка баланса">
        <div className={styles.summaryPrimary}>
          <span className={styles.metricLabel}>Доступно</span>
          <span className={styles.summaryPrimaryValue}>
            {formatPoints(totalPoints)}{" "}
            <span className={styles.summaryPrimaryUnit}>
              {pluralizePoints(totalPoints)}
            </span>
          </span>
        </div>
        <div className={styles.summaryDivider} aria-hidden="true" />
        <div className={styles.summaryMetrics}>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Заработано за всё время</span>
            <span className={styles.metricValue}>
              {formatPoints(lifetimePoints)}
            </span>
          </div>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Потрачено за всё время</span>
            <span className={styles.metricValue}>
              {formatPoints(spentTotal)}
            </span>
          </div>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Уровень</span>
            <span
              className={styles.levelChip}
              style={{ "--level-color": levelColor }}
            >
              <span className={styles.levelDot} aria-hidden="true" />
              {currentLevel?.name || "—"}
            </span>
            <span className={styles.levelProgress}>{levelProgress}</span>
          </div>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>Бонус к зачёту физ-ры</span>
            <span className={styles.metricValue}>+{bonusPercent}%</span>
          </div>
          <div className={styles.metric}>
            <span className={styles.metricLabel}>
              В зачёте физ-ры
              {semesterLabel ? ` · ${semesterLabel.toLowerCase()}` : ""}
            </span>
            <span className={styles.metricValue}>
              {formatPoints(physEdBonusSemester)}
            </span>
          </div>
        </div>
      </section>

      {/* Уровень 1: тулбар */}
      <div className={styles.toolbar}>
        <div
          className={styles.radioGroup}
          role="radiogroup"
          aria-label="Фильтр операций"
          onKeyDown={onRadioKeyDown}
        >
          {TYPE_FILTERS.map((f, i) => {
            const count =
              f.key === "all"
                ? stats.all
                : f.key === "income"
                  ? stats.income
                  : stats.expense;
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                ref={(el) => {
                  radioRefs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                className={`${styles.radioBtn} ${
                  active ? styles.radioBtnActive : ""
                }`}
                onClick={() => setType(f.key)}
              >
                {f.label}
                <span className={styles.radioCounter} aria-hidden="true">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className={styles.toolbarRight}>
          <div className={styles.presetGroup} role="group" aria-label="Период">
            <button
              type="button"
              className={`${styles.presetBtn} ${
                presetActive === "semester" ? styles.presetBtnActive : ""
              }`}
              aria-pressed={presetActive === "semester"}
              onClick={() => setMonth("semester")}
            >
              Семестр
            </button>
            <button
              type="button"
              className={`${styles.presetBtn} ${
                presetActive === "month" ? styles.presetBtnActive : ""
              }`}
              aria-pressed={presetActive === "month"}
              onClick={() => setMonth(currentMonthValue)}
            >
              Месяц
            </button>
            <button
              type="button"
              className={`${styles.presetBtn} ${
                presetActive === "all" ? styles.presetBtnActive : ""
              }`}
              aria-pressed={presetActive === "all"}
              onClick={() => setMonth("all")}
            >
              Всё время
            </button>
          </div>

          <label htmlFor="points-month-select" className={styles.toolbarLabel}>
            Месяц
          </label>
          <select
            id="points-month-select"
            className={styles.control}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          >
            <option value="all">Все месяцы</option>
            {month === "semester" && (
              <option value="semester">Этот семестр</option>
            )}
            {stats.months.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>

          <label htmlFor="points-wallet-select" className={styles.toolbarLabel}>
            Кошелёк
          </label>
          <select
            id="points-wallet-select"
            className={styles.control}
            value={wallet}
            onChange={(e) => setWalletFilter(e.target.value)}
          >
            {WALLET_OPTIONS.map((w) => (
              <option key={w.key} value={w.key}>
                {w.label}
              </option>
            ))}
          </select>

          <div className={styles.searchWrap}>
            <Search size={14} />
            <input
              type="search"
              className={styles.searchInput}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Заказ или событие…"
              aria-label="Поиск по операциям"
            />
          </div>

          <button
            type="button"
            className={styles.exportBtn}
            onClick={handleExport}
            disabled={exporting}
          >
            <Download size={14} />
            {exporting ? "Готовим…" : "Экспорт CSV"}
          </button>
        </div>
      </div>

      {/* Live-строка результата фильтра */}
      <p className={styles.resultLine} role="status">
        Показано {stats.visibleCount.toLocaleString("ru-RU")}{" "}
        {operationsWord(stats.visibleCount)} за {periodLabel}
        {walletLabel}
      </p>

      <PointsHistory
        pageSize={10}
        filter={filter}
        month={month}
        wallet={wallet}
        query={query}
        expandedIds={expandedIds}
        onSetExpandedIds={setExpandedIds}
        onResetFilters={resetFilters}
        onStats={handleStats}
      />

      <ToastContainer
        notifications={notifications}
        onClose={removeNotification}
      />
    </div>
  );
};

export default PointsTab;
