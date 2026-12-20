import React, { useCallback, useState } from "react";
import styles from "./PointsTab.module.css";
import PointsHistory from "./PointsHistory";
import { useProfileData } from "../ProfileDataContext";
import { pluralizePoints, formatBonus } from "./pointsUtils";
import useTabEntrance from "./useTabEntrance";

const FILTERS = [
  { key: "all", label: "Все" },
  { key: "income", label: "Начисления" },
  { key: "expense", label: "Списания" },
];

/*
 * Вкладка «Баллы» — лента операций по дням с бегущим балансом.
 *
 * Что осталось от прежней версии: сводная полоса (баланс / накопленный
 * итог / уровень / бонус к физ-ре) и делегирование пагинации в PointsHistory.
 *
 * Что новое: сегмент-контроль со счётчиками и селект месяца лежат здесь,
 * а сам фильтр применяется к загруженным операциям внутри PointsHistory.
 * Счётчики и список месяцев PointsHistory отдаёт наверх через onStats —
 * чтобы сегмент-контроль показывал реальные числа без повторного запроса.
 *
 * Поля уровня читаются в camelCase (bonusPercent), как в модели Prisma.
 */
const PointsTab = () => {
  const { totalPoints, lifetimePoints, physEdBonus, currentLevel, user } =
    useProfileData();
  const entranceRef = useTabEntrance();
  const [filter, setFilter] = useState("all");
  const [month, setMonth] = useState("all");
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
    Number(user?.physEdBonusPercent) || Number(currentLevel?.bonusPercent) || 0;
  const levelColor = currentLevel?.color || "#003466";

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
    <div className={styles.pointsTab} ref={entranceRef}>
      {/* Сводная полоса: баланс клуба, накопленный итог, уровень, зачёт
          физ-ры — отдельной переменной (User.physEdBonus), не частью
          общего счётчика (фикс ревью истории баллов). */}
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
          {/* Цвет ступени — только диск-заливка (§2.3: цвета уровней как
              текст на светлом проваливают контраст), название — чернилами */}
          <span className={styles.pointsStatsValue}>
            <span
              className={styles.pointsStatsDot}
              style={{ "--level-color": levelColor }}
              aria-hidden="true"
            />
            {currentLevel?.name || "—"}
          </span>
        </span>
        <span className={styles.pointsStatsDivider} aria-hidden="true" />
        <span className={styles.pointsStatsItem}>
          <span className={styles.pointsStatsLabel}>Бонус к физ-ре</span>
          <span className={styles.pointsStatsValue}>+{bonusPercent}%</span>
        </span>
        <span className={styles.pointsStatsDivider} aria-hidden="true" />
        <span className={styles.pointsStatsItem}>
          <span className={styles.pointsStatsLabel}>В зачёте физ-ры</span>
          <span className={styles.pointsStatsValue}>
            {formatBonus(physEdBonus || 0)} {pluralizePoints(physEdBonus || 0)}
          </span>
        </span>
      </div>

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
        pageSize={10}
        filter={filter}
        month={month}
        onStats={handleStats}
        onResetFilters={resetFilters}
      />
    </div>
  );
};

export default PointsTab;
