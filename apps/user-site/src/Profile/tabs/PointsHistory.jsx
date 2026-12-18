import React, { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./PointsHistory.module.css";
import { apiRequest } from "../../auth/apiClient";
import { useProfileData } from "../ProfileDataContext";
import { getTypeMeta, formatDate, pluralizePoints } from "./pointsUtils";
import { Plus, Minus, Info, Retry, ChevronDown, Clock, Receipt } from "./icons";

/*
 * История операций — лента по дням с бегущим балансом.
 *
 * Архитектура:
 *   - страницы грузятся через /profile/points?page=N&limit=K (как раньше);
 *   - бегущий баланс считается на клиенте реверс-обходом от totalPoints:
 *     balanceAfter(самая свежая) = totalPoints, дальше вычитаем points
 *     каждой более старой операции;
 *   - фильтр (sign + месяц createdAt) применяется на клиенте;
 *   - группировка по дням с липкими заголовками;
 *   - одна кодировка смысла: знак+цвет у числа, глиф+слово у типа
 *     (никаких ПРИХОД/РАСХОД-чипов и цветной левой границы);
 *   - строка раскрывается в полную карточку: время, тип, баланс после;
 *   - конец фида: «История за всё время · N операций · заработано X /
 *     потрачено Y» — только когда загрузили всё;
 *   - пустой фильтр — конкретный текст + кнопка сброса;
 *   - скелетоны на первой загрузке, retry на ошибку сети;
 *   - onStats отдаёт наверх счётчики и список месяцев для тулбара.
 */

const formatPoints = (n) => Number(n).toLocaleString("ru-RU");

/* Русское склонение по числу для слов, отличных от «балл». */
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

/* Человекочитаемый label для значения месяца YYYY-MM — нужен только для
   пустого состояния фильтра. */
const monthValueToLabel = (value) => {
  if (!value || value === "all") return "";
  const [y, m] = value.split("-");
  const d = new Date(Number(y), Number(m) - 1, 1);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("ru-RU", { month: "long", year: "numeric" });
};

const PointsHistory = ({
  pageSize = 10,
  filter = "all",
  month = "all",
  onStats,
  onResetFilters,
}) => {
  const { totalPoints } = useProfileData();

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [initialLoad, setInitialLoad] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState(null);
  const [expandedId, setExpandedId] = useState(null);

  const fetchHistory = useCallback(
    async (currentPage) => {
      setLoading(true);
      setError(null);
      try {
        const data = await apiRequest(
          `/profile/points?page=${currentPage}&limit=${pageSize}`,
        );
        const newItems = Array.isArray(data)
          ? data
          : (data?.data ?? data?.items ?? []);
        const total = Array.isArray(data) ? null : (data?.total ?? null);
        setItems(
          currentPage === 1 ? newItems : (prev) => [...prev, ...newItems],
        );
        setHasMore(
          total !== null
            ? currentPage * pageSize < total
            : newItems.length === pageSize,
        );
      } catch (err) {
        setError(err?.message || "Ошибка загрузки истории");
      } finally {
        setLoading(false);
        setInitialLoad(false);
      }
    },
    [pageSize],
  );

  useEffect(() => {
    fetchHistory(1);
  }, [fetchHistory]);

  // Статистика по загруженным операциям — наверх для тулбара.
  useEffect(() => {
    const all = items.length;
    const income = items.filter((i) => Number(i.points) > 0).length;
    const expense = items.filter((i) => Number(i.points) < 0).length;
    const monthMap = new Map();
    items.forEach((i) => {
      const d = new Date(i.createdAt);
      if (Number.isNaN(d.getTime())) return;
      const v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      if (!monthMap.has(v)) {
        const label = d.toLocaleString("ru-RU", {
          month: "long",
          year: "numeric",
        });
        monthMap.set(v, { value: v, label });
      }
    });
    const months = [...monthMap.values()].sort((a, b) =>
      b.value.localeCompare(a.value),
    );
    onStats?.({ all, income, expense, months });
  }, [items, onStats]);

  // Бегущий баланс: реверс-обход от totalPoints. Самая свежая операция
  // оставляет баланс = totalPoints, каждая более старая вычитает свой points.
  const enriched = useMemo(() => {
    let cumulative = 0;
    return items.map((item) => {
      const balanceAfter = totalPoints - cumulative;
      cumulative += Number(item.points) || 0;
      return { ...item, balanceAfter };
    });
  }, [items, totalPoints]);

  // Применяем фильтр (знак) + месяц (createdAt).
  const visible = useMemo(() => {
    return enriched.filter((item) => {
      const p = Number(item.points) || 0;
      if (filter === "income" && !(p > 0)) return false;
      if (filter === "expense" && !(p < 0)) return false;
      if (month !== "all") {
        const d = new Date(item.createdAt);
        if (Number.isNaN(d.getTime())) return false;
        const v = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
        if (v !== month) return false;
      }
      return true;
    });
  }, [enriched, filter, month]);

  // Группировка по дням.
  const dayGroups = useMemo(() => {
    const groups = new Map();
    visible.forEach((item) => {
      const d = new Date(item.createdAt);
      const key = Number.isNaN(d.getTime())
        ? `unknown-${item.id}`
        : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    return [...groups.entries()].map(([key, ops]) => {
      const d = new Date(key);
      const dateStr = Number.isNaN(d.getTime())
        ? "Без даты"
        : d.toLocaleString("ru-RU", {
            weekday: "long",
            day: "numeric",
            month: "long",
          });
      const daySum = ops.reduce((s, o) => s + (Number(o.points) || 0), 0);
      return { key, dateStr, ops, daySum };
    });
  }, [visible]);

  // Итог по всем загруженным операциям — для строки в конце фида.
  const totals = useMemo(() => {
    const earned = items.reduce(
      (s, i) => s + Math.max(0, Number(i.points) || 0),
      0,
    );
    const spent = items.reduce(
      (s, i) => s + Math.abs(Math.min(0, Number(i.points) || 0)),
      0,
    );
    return { earned, spent, count: items.length };
  }, [items]);

  const loadMore = () => {
    if (!loading && hasMore) {
      const next = page + 1;
      setPage(next);
      fetchHistory(next);
    }
  };

  const toggleExpand = (id) => {
    setExpandedId((prev) => (prev === id ? null : id));
  };

  /* --- состояния --- */

  if (initialLoad && loading) {
    return (
      <div className={styles.historyWrap} aria-busy="true" aria-live="polite">
        <ul className={styles.opsList}>
          {[0, 1, 2, 3, 4].map((i) => (
            <li key={i} className={styles.opRow}>
              <span className={`${styles.skeleton} ${styles.opGlyph}`} />
              <div className={styles.opMeta}>
                <span
                  className={`${styles.skeleton} ${styles.skeletonLine} ${styles.skeletonLineMedium}`}
                />
                <span
                  className={`${styles.skeleton} ${styles.skeletonLine} ${styles.skeletonLineShort} ${styles.skeletonLineThin}`}
                />
              </div>
              <span
                className={`${styles.skeleton} ${styles.skeletonBalance}`}
              />
              <span className={`${styles.skeleton} ${styles.skeletonAmount}`} />
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.historyWrap}>
        <div className={styles.retryBar}>
          <span className={styles.retryBarIcon}>
            <Retry size={16} />
          </span>
          <span>Не удалось загрузить историю операций: {error}</span>
          <button
            type="button"
            className={styles.retryBtn}
            onClick={() => {
              setInitialLoad(true);
              setPage(1);
              fetchHistory(1);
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

  // Операций нет вообще (не путать с пустым фильтром)
  if (items.length === 0) {
    return (
      <div className={styles.emptyFilter}>
        <h3 className={styles.emptyFilterTitle}>История пуста</h3>
        <p className={styles.emptyFilterText}>
          Здесь появятся ваши начисления за мероприятия, победы в турнирах и
          покупки в магазине за баллы. Запишитесь на первое событие, чтобы
          открыть баланс.
        </p>
      </div>
    );
  }

  // Пустой фильтр — конкретный текст + кнопка сброса
  if (visible.length === 0) {
    const filterLabel =
      filter === "income"
        ? "начислений"
        : filter === "expense"
          ? "списаний"
          : "операций";
    const monthLabel = month !== "all" ? ` в ${monthValueToLabel(month)}` : "";
    return (
      <div className={styles.emptyFilter}>
        <h3 className={styles.emptyFilterTitle}>
          Нет {filterLabel}
          {monthLabel}
        </h3>
        <p className={styles.emptyFilterText}>
          {filter === "expense"
            ? "Списаний за этот период не было — вы ещё не обменивали баллы в магазине."
            : filter === "income"
              ? "Начислений за этот период не было — баллы появятся после участия в мероприятии."
              : "Под выбранный фильтр ничего не подошло."}
        </p>
        <button
          type="button"
          className={styles.emptyFilterReset}
          onClick={onResetFilters}
        >
          <Retry size={13} />
          Сбросить фильтр
        </button>
      </div>
    );
  }

  return (
    <div className={styles.historyWrap}>
      {dayGroups.map((group) => (
        <div key={group.key} className={styles.dayGroup}>
          <div className={styles.dayHeader} role="heading" aria-level={2}>
            <span className={styles.dayHeaderDate}>{group.dateStr}</span>
            <span
              className={`${styles.dayHeaderMeta} ${
                group.daySum > 0
                  ? styles.dayHeaderMetaPositive
                  : group.daySum < 0
                    ? styles.dayHeaderMetaNegative
                    : ""
              }`}
            >
              {group.daySum > 0 ? "+" : ""}
              {formatPoints(group.daySum)}{" "}
              {pluralizePoints(Math.abs(group.daySum))} · {group.ops.length}{" "}
              {operationsWord(group.ops.length)}
            </span>
          </div>
          <ul className={styles.opsList}>
            {group.ops.map((item) => {
              const points = Number(item.points) || 0;
              const isPositive = points > 0;
              const isZero = points === 0;
              /* Спека «Баллы» §2: «+зелёный / −нейтральный / возврат
                 red-тон» — возврат средств красным, покупки без аларма */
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
              const isOpen = expandedId === item.id;
              return (
                <React.Fragment key={item.id}>
                  <li
                    className={styles.opRow}
                    role="button"
                    tabIndex={0}
                    aria-expanded={isOpen}
                    aria-controls={`op-detail-${item.id}`}
                    onClick={() => toggleExpand(item.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleExpand(item.id);
                      }
                    }}
                  >
                    <span
                      className={`${styles.opGlyph} ${
                        isRefund
                          ? styles.opGlyphRefund
                          : isPositive
                            ? styles.opGlyphIncome
                            : isZero
                              ? ""
                              : ""
                      }`}
                      aria-hidden="true"
                    >
                      <Glyph size={14} />
                    </span>
                    <div className={styles.opMeta}>
                      <span className={styles.opType}>{meta.label}</span>
                      <span className={styles.opReason}>
                        {item.reason || "Операция"}
                      </span>
                    </div>
                    <div className={styles.opBalanceAfter}>
                      <span className={styles.opBalanceAfterValue}>
                        {formatPoints(item.balanceAfter)}
                      </span>
                      <span className={styles.opBalanceAfterLabel}>
                        баланс после
                      </span>
                    </div>
                    <span
                      className={`${styles.opAmount} ${
                        isRefund
                          ? styles.opAmountRefund
                          : isPositive
                            ? styles.opAmountPositive
                            : isZero
                              ? styles.opAmountZero
                              : styles.opAmountNegative
                      }`}
                    >
                      {isPositive ? "+" : ""}
                      {formatPoints(points)}
                    </span>
                    <button
                      type="button"
                      className={`${styles.opExpandBtn} ${
                        isOpen ? styles.opExpandBtnOpen : ""
                      }`}
                      aria-label={
                        isOpen ? "Свернуть детали" : "Показать детали"
                      }
                      tabIndex={-1}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleExpand(item.id);
                      }}
                    >
                      <ChevronDown size={14} />
                    </button>
                  </li>
                  {isOpen && (
                    <li id={`op-detail-${item.id}`} className={styles.opDetail}>
                      <div className={styles.opDetailCell}>
                        <span className={styles.opDetailLabel}>Время</span>
                        <span className={styles.opDetailValue}>
                          <Clock size={12} /> {date.day} {date.month},{" "}
                          {date.time}
                        </span>
                      </div>
                      <div className={styles.opDetailCell}>
                        <span className={styles.opDetailLabel}>Тип</span>
                        <span className={styles.opDetailValue}>
                          {meta.label}
                        </span>
                      </div>
                      <div className={styles.opDetailCell}>
                        <span className={styles.opDetailLabel}>
                          Баланс после
                        </span>
                        <span className={styles.opDetailValue}>
                          {formatPoints(item.balanceAfter)}{" "}
                          {pluralizePoints(item.balanceAfter)}
                        </span>
                      </div>
                      <div className={styles.opDetailCell}>
                        <span className={styles.opDetailLabel}>Операция</span>
                        <span className={styles.opDetailValue}>
                          <Receipt size={12} /> №{item.id}
                        </span>
                      </div>
                    </li>
                  )}
                </React.Fragment>
              );
            })}
          </ul>
        </div>
      ))}

      {/* Кнопка «Загрузить ещё» — пагинация сохранена */}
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
            <>Загрузить ещё</>
          )}
        </button>
      )}

      {/* Конец фида — только когда загрузили всё */}
      {!hasMore && visible.length > 0 && (
        <div className={styles.historyEnd}>
          <span className={styles.historyEndTitle}>История за всё время</span>
          <div className={styles.historyEndStats}>
            <span>
              <span className={styles.historyEndStatsStrong}>
                {totals.count.toLocaleString("ru-RU")}
              </span>{" "}
              {operationsWord(totals.count)}
            </span>
            <span>
              заработано{" "}
              <span className={styles.historyEndStatsPositive}>
                +{formatPoints(totals.earned)}
              </span>
            </span>
            <span>
              потрачено{" "}
              <span className={styles.historyEndStatsNegative}>
                −{formatPoints(totals.spent)}
              </span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

export default PointsHistory;
