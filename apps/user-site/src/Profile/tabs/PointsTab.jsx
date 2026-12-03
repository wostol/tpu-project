import React, { useState } from "react";
import styles from "./ProfileTabs.module.css";
import PointsHistory from "./PointsHistory";

const FILTERS = [
  { key: "all", label: "Все операции" },
  { key: "income", label: "Начисления" },
  { key: "expense", label: "Списания" },
];

/*
 * Вкладка «Баллы» — полная история транзакций с фильтрами.
 *
 * Сводный блок «баланс / уровень / бонус» переехал в блок прогресса над
 * вкладками (см. ProfilePage.jsx) — он виден на всех вкладках сразу,
 * поэтому здесь больше не дублируется.
 *
 * Остаются: переключатель фильтра операций и компонент истории PointsHistory.
 * Поле user.points в БД отсутствует — баланс всегда User.totalPoints и
 * уже лежит в контексте; вкладке «Баллы» теперь вообще не нужен контекст,
 * она только фильтрует историю.
 */
const PointsTab = () => {
  const [filter, setFilter] = useState("all");

  return (
    <div className={styles.pointsTab}>
      {/* Фильтр операций */}
      <div
        className={styles.pointsFilters}
        role="group"
        aria-label="Фильтр операций"
      >
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className={`${styles.pointsFilterBtn} ${filter === f.key ? styles.pointsFilterBtnActive : ""}`}
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* История операций */}
      <PointsHistory pageSize={10} filter={filter} />
    </div>
  );
};

export default PointsTab;
