import React, { useCallback, useState } from "react";
import styles from "./PointsTab.module.css";
import PointsHistory from "./PointsHistory";
import { useProfileData } from "../ProfileDataContext";
import { pluralizePoints, formatBonus } from "./pointsUtils";
import { apiDownload } from "../../auth/apiClient";
import { Info, ArrowDown } from "./icons";

const FILTERS = [
  { key: "all", label: "Все" },
  { key: "income", label: "Начисления" },
  { key: "expense", label: "Списания" },
];

/*
 * Вкладка «Баллы» — валюта клуба (UX-спека, раздел 2).
 *
 * Сводная полоса (доступно · накоплено итог · уровень · % физ-ры),
 * сегмент-контроль со счётчиками + селект месяца, лента операций
 * по дням с бегущим балансом (PointsHistory).
 *
 * Блок физ-ре — справка: «за семестр +N» (physEdBonusSemester) и
 * «за всё время +M» (physEdBonus) из /profile/me; кнопка «Скачать
 * справку (xlsx)» видна только ролям, которым разрешён отчёт
 * (GET /reports/phys-ed-bonus — ADMIN/PF); студенту — честная строка,
 * где брать справку, без фейковой кнопки.
 */

const REPORT_ROLES = ["ADMIN", "PF"];

const PointsTab = () => {
  const {
    totalPoints,
    lifetimePoints,
    currentLevel,
    user,
    profile,
    physEdBonus,
    physEdBonusSemester,
  } = useProfileData();
  const [filter, setFilter] = useState("all");
  const [month, setMonth] = useState("all");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState(null);
  const [stats, setStats] = useState({
    all: 0,
    income: 0,
    expense: 0,
    months: [],
  });

  // B-016: приоритет — личный снимок процента из /profile/me
  // (physEdBonusPercent фиксируется LevelUpHandler'ом при переходе уровня);
  // 0 = уровень не зафиксирован — динамический расчёт, как раньше.
  const bonusPercent =
    Number(profile?.physEdBonusPercent) ||
    Number(user?.physEdBonusPercent) ||
    Number(currentLevel?.bonusPercent) ||
    0;
  const levelColor = currentLevel?.color || "#003465";

  const canDownloadReport = REPORT_ROLES.includes(user?.role);

  const downloadReport = async () => {
    setReportBusy(true);
    setReportError(null);
    try {
      await apiDownload("/reports/phys-ed-bonus?format=xlsx", {
        fallbackName: "phys-ed-bonus.xlsx",
      });
    } catch (e) {
      setReportError(e?.message || "Не удалось скачать отчёт");
    } finally {
      setReportBusy(false);
    }
  };

  const handleStats = useCallback((next) => {
    setStats((prev) =>
      prev.all === next.all &&
      prev.income === next.income &&
      prev.expense === next.expense &&
      prev.months.length === next.months.length
        ? prev
        : next,
    );
  }, []);

  const resetFilters = () => {
    setFilter("all");
    setMonth("all");
  };

  return (
    <div className={styles.pointsTab}>
      {/* Сводная полоса */}
      <div className={styles.pointsStatsRow}>
        <span className={styles.pointsStatsItem}>
          <span className={styles.pointsStatsLabel}>Доступно</span>
          <span
            className={`${styles.pointsStatsValue} ${styles.pointsStatsValueAccent}`}
          >
            {totalPoints.toLocaleString("ru-RU")} {pluralizePoints(totalPoints)}
          </span>
        </span>
        <span className={styles.pointsStatsDivider} aria-hidden="true" />
        <span className={styles.pointsStatsItem}>
          <span className={styles.pointsStatsLabel}>
            Заработано за всё время
          </span>
          <span className={styles.pointsStatsValue}>
            {lifetimePoints.toLocaleString("ru-RU")}{" "}
            {pluralizePoints(lifetimePoints)}
          </span>
        </span>
        <span className={styles.pointsStatsDivider} aria-hidden="true" />
        <span className={styles.pointsStatsItem}>
          <span className={styles.pointsStatsLabel}>Уровень</span>
          <span
            className={styles.pointsStatsValue}
            style={{ color: levelColor }}
          >
            {currentLevel?.name || "—"}
          </span>
        </span>
        <span className={styles.pointsStatsDivider} aria-hidden="true" />
        <span className={styles.pointsStatsItem}>
          <span className={styles.pointsStatsLabel}>Бонус к физ-ре</span>
          <span className={styles.pointsStatsValue}>+{bonusPercent}%</span>
        </span>
      </div>

      {/* Блок физ-ре — справка (спека, раздел 2.4) */}
      <section
        className={styles.physEdBlock}
        aria-label="Зачёт по физическому воспитанию"
      >
        <div className={styles.physEdMain}>
          <p className={styles.physEdLabel}>
            Зачёт по физическому воспитанию
            {bonusPercent > 0 && (
              <span className={styles.physEdPercent}>+{bonusPercent}%</span>
            )}
          </p>
          <p className={styles.physEdValue}>
            За семестр +{formatBonus(physEdBonusSemester)}
            <span className={styles.physEdSub}>
              {" "}
              · за всё время +{formatBonus(physEdBonus)}
            </span>
          </p>
        </div>
        {canDownloadReport ? (
          <button
            type="button"
            className={styles.physEdDownload}
            onClick={downloadReport}
            disabled={reportBusy}
          >
            <ArrowDown size={14} />
            {reportBusy ? "Готовим…" : "Скачать справку (xlsx)"}
          </button>
        ) : (
          <p className={styles.physEdNote}>
            <Info size={13} />
            Справку для кафедры готовит спортклуб — обратитесь к куратору
            программы.
          </p>
        )}
        {reportError && (
          <p className={styles.physEdError} role="alert">
            {reportError}
          </p>
        )}
      </section>

      {/* Тулбар: сегмент-контроль + селект месяца */}
      <div className={styles.pointsToolbar}>
        <div
          className={styles.segmentControl}
          role="group"
          aria-label="Фильтр операций"
        >
          {FILTERS.map((f) => {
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
                type="button"
                className={`${styles.segmentBtn} ${
                  active ? styles.segmentBtnActive : ""
                }`}
                aria-pressed={active}
                onClick={() => setFilter(f.key)}
              >
                {f.label}
                <span className={styles.segmentCounter} aria-hidden="true">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className={styles.monthSelectWrap}>
          <label
            htmlFor="points-month-select"
            className={styles.pointsStatsLabel}
          >
            Месяц
          </label>
          <select
            id="points-month-select"
            className={styles.monthSelect}
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          >
            <option value="all">Все месяцы</option>
            {stats.months.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <span className={styles.srOnly} aria-live="polite">
        {stats.all === 0
          ? "Операций пока не загружено"
          : `Загружено ${stats.all} операций`}
      </span>

      <PointsHistory
        pageSize={20}
        filter={filter}
        month={month}
        onStats={handleStats}
        onResetFilters={resetFilters}
      />
    </div>
  );
};

export default PointsTab;
