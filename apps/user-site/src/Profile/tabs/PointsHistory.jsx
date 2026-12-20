import React, { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./PointsHistory.module.css";
import { apiRequest } from "../../auth/apiClient";
import { useProfileData } from "../ProfileDataContext";
import {
  getTypeMeta,
  formatDate,
  pluralizePoints,
  isPhysEdEntry,
} from "./pointsUtils";
import { Retry, ChevronDown } from "./icons";
import useTabEntrance from "./useTabEntrance";

/*
 * История операций — лента по дням с бегущим балансом.
 *
 * Архитектура:
 *   - страницы грузятся через /profile/points?page=N&limit=K (как раньше);
 *   - БЕГУЩИЙ БАЛАНС СЧИТАЕТСЯ В ДВУХ ВАЛЮТАХ (фикс ревью):
 *     записи entryType='phys_ed_bonus' идут в зачёт по физкультуре
 *     (User.physEdBonus) и НЕ меняют баланс баллов клуба (totalPoints) —
 *     раньше они попадали в общий счётчик и история врала. Теперь у
 *     обычной операции колонка «баланс после» (реверс-обход от
 *     totalPoints), у бонуса физ-ры — «в зачёте физ-ры» (реверс-обход от
 *     physEdBonus);
 *   - РАСКРЫТИЕ ДЕТАЛЕЙ — МУЛЬТИВРЕМЕННОЕ (фикс ревью): открыто может
 *     быть сколько угодно строк сразу (expandedIds — Set), плюс кнопки
 *     «Открыть все» / «Свернуть все» над лентой. Раньше активной могла
 *     быть только одна строка;
 *   - детальная строка всегда в DOM и раскрывается анимацией
 *     grid-template-rows 0fr→1fr (§5 DESIGN.md), visibility управляет
 *     доступностью для скринридеров;
 *   - глифы-кружки с Plus/Minus у строк убраны (переизбыток SVG):
 *     знак несёт само число, тип — подпись;
 *   - группировка по дням с липкими заголовками; в итоге дня сумма
 *     разделена на «баллы клуба» и «физ-ру»;
 *   - конец фида: «заработано / потрачено» — только баллы клуба,
 *     зачёт физкультуры — отдельной строкой;
 *   - скелетоны на первой загрузке, retry на ошибку сети;
 *   - onStats отдаёт наверх счётчики и список месяцев для тулбара;
 *   - появление ленты — GSAP-каскад (useTabEntrance).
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
  const { totalPoints, physEdBonus } = useProfileData();
  const entranceRef = useTabEntrance();

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [initialLoad, setInitialLoad] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState(null);
  // Мультивременное раскрытие: Set открытых id (раньше — один id).
  const [expandedIds, setExpandedIds] = useState(() => new Set());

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

  /* Бегущий баланс в двух валютах (реверс-обход от свежих к старым):
   *   - club:   balanceAfter = totalPoints − сумма points более свежих
   *             НЕ-физра операций; физра в обход не входит;
   *   - physEd: physAfter = physEdBonus − сумма points более свежих
   *             физра-операций.
   * Самая свежая операция оставляет баланс = текущему значению из
   * профиля (totalPoints / physEdBonus). */
  const enriched = useMemo(() => {
    let clubCum = 0;
    let physCum = 0;
    return items.map((item) => {
      const points = Number(item.points) || 0;
      if (isPhysEdEntry(item)) {
        const physAfter = physEdBonus - physCum;
        physCum += points;
        return { ...item, physAfter, balanceAfter: null };
      }
      const balanceAfter = totalPoints - clubCum;
      clubCum += points;
      return { ...item, balanceAfter, physAfter: null };
    });
  }, [items, totalPoints, physEdBonus]);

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

  // Группировка по дням. Итог дня разделён: баллы клуба и зачёт физ-ры
  // считаются отдельно, чтобы заголовок дня не склеивал две валюты.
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
      let daySum = 0;
      let dayPhysSum = 0;
      ops.forEach((o) => {
        const p = Number(o.points) || 0;
        if (isPhysEdEntry(o)) dayPhysSum += p;
        else daySum += p;
      });
      return { key, dateStr, ops, daySum, dayPhysSum };
    });
  }, [visible]);

  // Итог по всем загруженным операциям — для строки в конце фида.
  // Заработано/потрачено — только баллы клуба; физра — отдельной строкой.
  const totals = useMemo(() => {
    let earned = 0;
    let spent = 0;
    let physEd = 0;
    items.forEach((i) => {
      const p = Number(i.points) || 0;
      if (isPhysEdEntry(i)) {
        physEd += Math.max(0, p);
        return;
      }
      if (p > 0) earned += p;
      else spent += Math.abs(p);
    });
    return { earned, spent, physEd, count: items.length };
  }, [items]);

  const loadMore = () => {
    if (!loading && hasMore) {
      const next = page + 1;
      setPage(next);
      fetchHistory(next);
    }
  };

  /* Мультивременное раскрытие: клик по строке toggлит только её. */
  const toggleExpand = (id) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  /* «Открыть все / Свернуть все»: одна кнопка на всю ленту. */
  const allOpen = visible.length > 0 && expandedIds.size >= visible.length;
  const toggleAll = () => {
    setExpandedIds(allOpen ? new Set() : new Set(visible.map((i) => i.id)));
  };

  /* --- состояния --- */

  if (initialLoad && loading) {
    return (
      <div className={styles.historyWrap} aria-busy="true" aria-live="polite">
        <ul className={styles.opsList}>
          {[0, 1, 2, 3, 4].map((i) => (
            <li key={i} className={styles.opRow}>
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
              setExpandedIds(new Set());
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
    <div className={styles.historyWrap} ref={entranceRef}>
      {/* Раскрытие всех деталей одной кнопкой (ревью: раньше максимум
          одна строка была открыта одновременно). */}
      <div className={styles.expandAllBar}>
        <span className={styles.expandAllHint}>
          {expandedIds.size > 0
            ? `Открыто деталей: ${expandedIds.size} из ${visible.length}`
            : "Нажмите на строку, чтобы увидеть детали"}
        </span>
        <button
          type="button"
          className={styles.expandAllBtn}
          onClick={toggleAll}
          aria-expanded={allOpen}
        >
          <ChevronDown
            size={13}
            className={allOpen ? styles.expandAllIconOpen : ""}
          />
          {allOpen ? "Свернуть все" : "Открыть все"}
        </button>
      </div>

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
              {group.daySum !== 0 && (
                <>
                  {group.daySum > 0 ? "+" : ""}
                  {formatPoints(group.daySum)}{" "}
                  {pluralizePoints(Math.abs(group.daySum))}
                  {" · "}
                </>
              )}
              {group.dayPhysSum > 0 && (
                <span className={styles.dayHeaderMetaPhys}>
                  физ-ра +{formatPoints(group.dayPhysSum)} ·{" "}
                </span>
              )}
              {group.ops.length} {operationsWord(group.ops.length)}
            </span>
          </div>
          <ul className={styles.opsList}>
            {group.ops.map((item) => {
              const points = Number(item.points) || 0;
              const isPositive = points > 0;
              const isZero = points === 0;
              const isPhysEd = isPhysEdEntry(item);
              /* Спека «Баллы» §2: «+зелёный / −нейтральный / возврат
                 red-тон» — возврат средств красным, покупки без аларма */
              const isRefund =
                item.entryType === "refund" ||
                /^возврат/i.test(item.reason || "");
              const meta = getTypeMeta(item.reason, points, item.entryType);
              const date = formatDate(item.createdAt);
              const isOpen = expandedIds.has(item.id);
              return (
                <React.Fragment key={item.id}>
                  <li
                    className={`${styles.opRow} ${
                      isPhysEd ? styles.opRowPhys : ""
                    }`}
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
                    <div className={styles.opMeta}>
                      <span className={styles.opType}>
                        {meta.label}
                        {isPhysEd && (
                          <span className={styles.opTypeTag}>физ-ра</span>
                        )}
                      </span>
                      <span className={styles.opReason}>
                        {item.reason || "Операция"}
                      </span>
                    </div>
                    {/* Колонка валюты: у физры — свой счётчик, у
                        остальных — баланс клуба после операции. */}
                    <div className={styles.opBalanceAfter}>
                      {isPhysEd ? (
                        <>
                          <span className={styles.opBalanceAfterValue}>
                            {formatPoints(item.physAfter)}
                          </span>
                          <span className={styles.opBalanceAfterLabel}>
                            в зачёте физ-ры
                          </span>
                        </>
                      ) : (
                        <>
                          <span className={styles.opBalanceAfterValue}>
                            {formatPoints(item.balanceAfter)}
                          </span>
                          <span className={styles.opBalanceAfterLabel}>
                            баланс после
                          </span>
                        </>
                      )}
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
                    <span
                      className={`${styles.opExpandBtn} ${
                        isOpen ? styles.opExpandBtnOpen : ""
                      }`}
                      aria-hidden="true"
                    >
                      <ChevronDown size={14} />
                    </span>
                  </li>
                  {/* Детали всегда в DOM: раскрытие — grid-template-rows,
                      доступность — visibility (см. .opDetailClip). */}
                  <li
                    id={`op-detail-${item.id}`}
                    className={styles.opDetail}
                    data-open={isOpen ? "true" : "false"}
                  >
                    <div className={styles.opDetailClip}>
                      <div className={styles.opDetailInner}>
                        <div className={styles.opDetailCell}>
                          <span className={styles.opDetailLabel}>Время</span>
                          <span className={styles.opDetailValue}>
                            {date.day} {date.month}, {date.time}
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
                            {isPhysEd ? "В зачёте физ-ры" : "Баланс после"}
                          </span>
                          <span className={styles.opDetailValue}>
                            {isPhysEd
                              ? `${formatPoints(item.physAfter)} ${pluralizePoints(item.physAfter)}`
                              : `${formatPoints(item.balanceAfter)} ${pluralizePoints(item.balanceAfter)}`}
                          </span>
                        </div>
                        <div className={styles.opDetailCell}>
                          <span className={styles.opDetailLabel}>Операция</span>
                          <span className={styles.opDetailValue}>
                            №{item.id}
                          </span>
                        </div>
                      </div>
                    </div>
                  </li>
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
          {totals.physEd > 0 && (
            <span className={styles.historyEndPhys}>
              И ещё {formatPoints(totals.physEd)}{" "}
              {pluralizePoints(totals.physEd)} начислено в зачёт по физкультуре
              — они не входят в баланс баллов клуба.
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export default PointsHistory;
