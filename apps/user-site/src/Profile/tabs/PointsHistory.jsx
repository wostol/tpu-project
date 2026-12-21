import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./PointsHistory.module.css";
import { apiRequest } from "../../auth/apiClient";
import { useProfileData } from "../ProfileDataContext";
import {
  classifyEntry,
  formatDayLabel,
  formatDelta,
  formatPoints,
  makeOrderResolver,
  matchEntry,
  monthKey,
  monthKeyToLabel,
  relativeDayLabel,
  withRunningBalances,
} from "./pointsUtils";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Cart,
  Cap,
  ChevronDown,
  Clock,
  Medal,
  Receipt,
  Retry,
  Star,
  Trophy,
  Undo,
  Whistle,
} from "./icons";

/*
 * История операций — финансовый журнал по аудиту вкладки «Баллы» (§4).
 *
 * Уровень 2 — ленджер, группированный по дням:
 *   - три тона поверхности: полоса дня (ground) / строка (panel) /
 *     вложение раскрытия (well) — §3.1;
 *   - фиксированные правые колонки (баланс 120px / дельта 96px / хвост
 *     24px) + tabular-nums — числа стоят по колонкам;
 *   - дата группы с годом + относительный чип («сегодня», «вчера») —
 *     §3.2; разделитель месяцев при смене месяца;
 *   - дельта строки: green-11/red-11, знак всегда явный, минус U+2212 —
 *     §3.3/P0; глиф типа нейтральный (ink-10) — оттенок несёт только
 *     направление потока;
 *   - титул = ОБЪЕКТ («Футболка „Сибирские львы“»), контекст — в
 *     подзаголовке; тавтологии «Покупка: Покупка…» больше нет.
 *
 * Уровень 3 — раскрытие (§5, матрица типов):
 *   - правило-предохранитель: шеврон рисуем только когда раскрытие
 *     даёт ≥2 новых фактов (заказ/событие/breakdown); иначе — прямая
 *     ссылка вместо шеврона, либо статичная строка;
 *   - состав: время · тип и № · кошелёк · источник → причина →
 *     breakdown + баланс «до → после» + ссылки-чипы; у покупок —
 *     состав заказа (ленивый GET /profile/orders/:id); у физ-ры —
 *     коэффициент, база и родительская операция.
 *
 * Прочее:
 *   - бегущий баланс по ДВУМ кошелькам (withRunningBalances) — записи
 *     физ-ры больше не сдвигают клубный баланс;
 *   - многострочное раскрытие + «Открыто деталей: N из M» / «Открыть
 *     все» (live-регион), раскрытия анимируются grid-rows;
 *   - список открытых строк приходит из URL (?open=) и переживает
 *     reload/«назад»/шаринг — состоянием владеет PointsTab;
 *   - итоги диапазона считаются по ТЕКУЩЕМУ ФИЛЬТРУ (§4 Уровень 4);
 *   - pager «Показать ещё N» + skeleton-строки при подгрузке;
 *   - пустые состояния: нет истории / пусто по фильтру / ошибка сети.
 */

const GLYPHS = {
  cart: Cart,
  undo: Undo,
  trophy: Trophy,
  medal: Medal,
  whistle: Whistle,
  cap: Cap,
  activity: Activity,
  star: Star,
  receipt: Receipt,
};

const TYPE_LABELS = {
  purchase: "Покупка",
  refund: "Возврат",
  physed: "Бонус физ-ры",
  event: "Мероприятие",
  generic: "Операция",
};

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

/* Правило-предохранитель (§3.4): считаем «богатые» факты раскрытия —
 * заказ найден (статус + состав), breakdown события, разбор физ-ры.
 * Базовые мета-поля (время, №, баланс до) новыми фактами не считаем. */
const rowMode = (item) => {
  const c = item.cls;
  if (c.order || c.kind === "physed" || (c.kind === "event" && c.breakdown)) {
    return "expand";
  }
  if (c.orderLink || c.eventId) return "link";
  return "static";
};

const DetailCell = ({ label, children }) => (
  <div className={styles.opDetailCell}>
    <span className={styles.opDetailLabel}>{label}</span>
    <span className={styles.opDetailValue}>{children}</span>
  </div>
);

const OperationRow = ({ item, mode, isOpen, onToggle, orderDetail }) => {
  const points = Number(item.points) || 0;
  const c = item.cls;
  const Glyph = GLYPHS[c.icon] || Star;
  const d = new Date(item.createdAt);
  const time = Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const balanceBefore = item.balanceAfter - points;
  const signClass =
    points > 0
      ? styles.opAmountPositive
      : points < 0
        ? styles.opAmountNegative
        : styles.opAmountZero;
  const expandable = mode === "expand";
  const linkTo = c.orderLink
    ? `/profile/orders/${c.orderLink}`
    : c.eventId
      ? `/event/${c.eventId}`
      : null;
  const linkLabel = c.orderLink ? "Открыть заказ" : "Открыть событие";

  const items =
    orderDetail?.status === "ready" ? orderDetail.data?.items : null;
  const physCoef =
    c.kind === "physed" && c.physBase > 0 && c.physBonus != null
      ? Math.round((c.physBonus / c.physBase) * 100)
      : null;

  return (
    <li className={styles.opItem}>
      <div
        className={[
          styles.opRow,
          expandable ? styles.opRowClickable : "",
          isOpen ? styles.opRowOpen : "",
        ]
          .filter(Boolean)
          .join(" ")}
        role={expandable ? "button" : undefined}
        tabIndex={expandable ? 0 : -1}
        aria-expanded={expandable ? isOpen : undefined}
        aria-controls={expandable ? `op-detail-${item.id}` : undefined}
        onClick={expandable ? () => onToggle(item.id) : undefined}
        onKeyDown={
          expandable
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onToggle(item.id);
                }
              }
            : undefined
        }
      >
        <span className={styles.opGlyph} aria-hidden="true">
          <Glyph size={18} />
        </span>
        <div className={styles.opMain}>
          <span className={styles.opTitle}>{c.title}</span>
          <span className={styles.opSubtitle}>{c.subtitle}</span>
          {c.chips.length > 0 && (
            <span className={styles.opChips}>
              {c.chips.map((chip) => (
                <span
                  key={chip.label}
                  className={
                    chip.tone === "identity"
                      ? styles.chipIdentity
                      : chip.tone === "muted"
                        ? styles.chipMuted
                        : styles.chipWell
                  }
                >
                  {chip.label}
                </span>
              ))}
            </span>
          )}
        </div>
        <div className={styles.opBalance}>
          <span className={styles.opBalanceValue}>
            {formatPoints(item.balanceAfter)}
          </span>
          <span className={styles.opBalanceLabel}>
            {c.wallet === "physed" ? "в зачёте после" : "баланс после"}
          </span>
        </div>
        <span className={styles.opAmountCol}>
          <span className={`${styles.opAmount} ${signClass}`}>
            {formatDelta(points)}
          </span>
          <span className={styles.opBalanceMobile} aria-hidden="true">
            → {formatPoints(item.balanceAfter)}
          </span>
        </span>
        <span className={styles.opTail} aria-hidden={!expandable}>
          {expandable ? (
            <ChevronDown
              size={16}
              className={isOpen ? styles.opChevronOpen : styles.opChevron}
            />
          ) : mode === "link" ? (
            <Link
              to={linkTo}
              className={styles.opDirectLink}
              aria-label={linkLabel}
              tabIndex={0}
            >
              <ArrowUpRight size={16} />
            </Link>
          ) : null}
        </span>
      </div>

      {expandable && (
        <div
          id={`op-detail-${item.id}`}
          className={`${styles.opDetailWrap} ${
            isOpen ? styles.opDetailWrapOpen : ""
          }`}
          aria-hidden={!isOpen}
        >
          <div className={styles.opDetailInner}>
            <div className={styles.opDetail}>
              <div className={styles.opDetailGrid}>
                <DetailCell label="Время">
                  <Clock size={12} /> {time}
                </DetailCell>
                <DetailCell label="Тип и №">
                  {TYPE_LABELS[c.kind]} · № {item.id}
                </DetailCell>
                <DetailCell label="Кошелёк">
                  {c.wallet === "physed" ? "Физ-ра" : "Клуб"}
                </DetailCell>
                <DetailCell label="Источник">{c.source}</DetailCell>
              </div>

              <div className={styles.opDetailRow}>
                <span className={styles.opDetailLabel}>Причина</span>
                <span className={styles.opDetailReason}>
                  {item.reason || "—"}
                </span>
              </div>

              {items && items.length > 0 && (
                <div className={styles.opDetailRow}>
                  <span className={styles.opDetailLabel}>Состав заказа</span>
                  <ul className={styles.orderItems}>
                    {items.map((oi) => (
                      <li key={oi.id} className={styles.orderItem}>
                        <span className={styles.orderItemName}>
                          {oi.name}
                          {oi.sizeLabel ? `, размер ${oi.sizeLabel}` : ""}
                        </span>
                        <span className={styles.orderItemSum}>
                          {oi.quantity} × {formatPoints(oi.points)} ={" "}
                          {formatPoints(oi.linePoints)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {c.kind === "physed" && (
                <div className={styles.opDetailRow}>
                  <span className={styles.opDetailLabel}>Расчёт</span>
                  <span className={styles.opDetailText}>
                    {c.physBase != null && physCoef != null
                      ? `база ${formatPoints(c.physBase)} × ≈${physCoef}% → +${formatPoints(c.physBonus)} в зачёт физ-ры`
                      : `+${formatPoints(c.physBonus ?? points)} в зачёт физ-ры`}
                  </span>
                </div>
              )}

              <div className={styles.opDetailBottom}>
                {c.breakdown && (
                  <span className={styles.breakdown}>
                    {c.breakdown
                      .map((b) => `${b.label} ${formatDelta(b.points)}`)
                      .join(" · ")}
                  </span>
                )}
                <span className={styles.balancePair}>
                  {formatPoints(balanceBefore)}
                  <ArrowRight size={12} />
                  {formatPoints(item.balanceAfter)}
                </span>
                {(c.orderLink || c.eventId) && (
                  <span className={styles.detailLinks}>
                    {c.orderLink && (
                      <Link
                        to={`/profile/orders/${c.orderLink}`}
                        className={styles.detailLink}
                        tabIndex={isOpen ? 0 : -1}
                      >
                        Открыть заказ <ArrowUpRight size={12} />
                      </Link>
                    )}
                    {c.eventId && (
                      <Link
                        to={`/event/${c.eventId}`}
                        className={styles.detailLink}
                        tabIndex={isOpen ? 0 : -1}
                      >
                        Открыть событие <ArrowUpRight size={12} />
                      </Link>
                    )}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </li>
  );
};

const PointsHistory = ({
  pageSize = 10,
  filter = "all",
  month = "all",
  wallet = "all",
  query = "",
  expandedIds,
  onSetExpandedIds,
  onResetFilters,
  onStats,
}) => {
  const { totalPoints, physEdBonus, orders } = useProfileData();

  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [initialLoad, setInitialLoad] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState(null);
  const [orderDetails, setOrderDetails] = useState({}); // orderId → {status, data}

  const expandedSet = useMemo(
    () =>
      expandedIds instanceof Set
        ? expandedIds
        : new Set(Array.isArray(expandedIds) ? expandedIds : []),
    [expandedIds],
  );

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
          : (data?.items ?? data?.data ?? []);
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

  /* Бегущий баланс по двум кошелькам + классификация строк. */
  const resolveOrder = useMemo(() => makeOrderResolver(orders), [orders]);
  const classified = useMemo(
    () =>
      withRunningBalances(items, totalPoints, physEdBonus).map((item) => ({
        ...item,
        cls: classifyEntry(item, resolveOrder),
      })),
    [items, totalPoints, physEdBonus, resolveOrder],
  );

  const visible = useMemo(
    () =>
      classified.filter((item) =>
        matchEntry(item, { filter, month, wallet, query }),
      ),
    [classified, filter, month, wallet, query],
  );

  /* Статистика наверх (тулбар PointsTab): счётчики по зоне
   * месяц+кошелёк+поиск (без типа), месяцы для селекта (из всех
   * загруженных), видимая строка live-региона. */
  useEffect(() => {
    const scoped = classified.filter((item) =>
      matchEntry(item, { filter: "all", month, wallet, query }),
    );
    const income = scoped.filter((i) => Number(i.points) > 0).length;
    const expense = scoped.filter((i) => Number(i.points) < 0).length;
    const monthMap = new Map();
    items.forEach((i) => {
      const d = new Date(i.createdAt);
      if (Number.isNaN(d.getTime())) return;
      const v = monthKey(d);
      if (!monthMap.has(v)) {
        monthMap.set(v, { value: v, label: monthKeyToLabel(v) });
      }
    });
    const months = [...monthMap.values()].sort((a, b) =>
      b.value.localeCompare(a.value),
    );
    onStats?.({
      all: scoped.length,
      income,
      expense,
      months,
      visibleCount: visible.length,
    });
  }, [classified, items, filter, month, wallet, query, onStats, visible]);

  /* Группировка по дням (новые сверху, как отдаёт API). */
  const dayGroups = useMemo(() => {
    const groups = [];
    let current = null;
    visible.forEach((item) => {
      const d = new Date(item.createdAt);
      const key = Number.isNaN(d.getTime())
        ? `unknown-${item.id}`
        : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      if (!current || current.key !== key) {
        current = { key, date: Number.isNaN(d.getTime()) ? null : d, ops: [] };
        groups.push(current);
      }
      current.ops.push(item);
    });
    return groups.map((g) => ({
      ...g,
      daySum: g.ops.reduce((s, o) => s + (Number(o.points) || 0), 0),
    }));
  }, [visible]);

  /* Итоги диапазона — по текущему фильтру, не «за всё время» (§4). */
  const rangeTotals = useMemo(() => {
    const earned = visible.reduce(
      (s, i) => s + Math.max(0, Number(i.points) || 0),
      0,
    );
    const spent = visible.reduce(
      (s, i) => s + Math.abs(Math.min(0, Number(i.points) || 0)),
      0,
    );
    return { earned, spent, count: visible.length };
  }, [visible]);

  /* Ленивая догрузка состава заказа для раскрытых покупок. */
  const expandedKey = useMemo(
    () => [...expandedSet].sort((a, b) => a - b).join(","),
    [expandedSet],
  );
  useEffect(() => {
    if (!expandedKey) return;
    const need = visible.filter(
      (it) =>
        expandedSet.has(it.id) &&
        (it.cls.kind === "purchase" || it.cls.kind === "refund") &&
        it.cls.order &&
        !orderDetails[it.cls.order.id],
    );
    need.forEach(async (it) => {
      const id = it.cls.order.id;
      setOrderDetails((prev) =>
        prev[id] ? prev : { ...prev, [id]: { status: "loading" } },
      );
      try {
        const data = await apiRequest(`/profile/orders/${id}`);
        setOrderDetails((prev) => ({
          ...prev,
          [id]: { status: "ready", data },
        }));
      } catch {
        setOrderDetails((prev) => ({ ...prev, [id]: { status: "error" } }));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedKey, visible, orderDetails]);

  const expandableIds = useMemo(
    () => visible.filter((it) => rowMode(it) === "expand").map((it) => it.id),
    [visible],
  );
  const openCount = useMemo(
    () => expandableIds.filter((id) => expandedSet.has(id)).length,
    [expandableIds, expandedSet],
  );
  const allOpen =
    expandableIds.length > 0 && openCount === expandableIds.length;

  const toggleExpand = (id) => {
    const next = new Set(expandedSet);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onSetExpandedIds?.(next);
  };

  const loadMore = () => {
    if (!loading && hasMore) {
      const next = page + 1;
      setPage(next);
      fetchHistory(next);
    }
  };

  /* --- состояния --- */

  if (initialLoad && loading) {
    return (
      <div className={styles.historyWrap} aria-busy="true">
        <ul className={styles.opsList}>
          {[0, 1, 2, 3, 4].map((i) => (
            <li key={i} className={styles.opItem}>
              <div className={styles.opRow}>
                <span className={`${styles.skeleton} ${styles.opGlyph}`} />
                <div className={styles.opMain}>
                  <span
                    className={`${styles.skeleton} ${styles.skeletonLine} ${styles.skeletonLineMedium}`}
                  />
                  <span
                    className={`${styles.skeleton} ${styles.skeletonLine} ${styles.skeletonLineThin} ${styles.skeletonLineShort}`}
                  />
                </div>
                <span
                  className={`${styles.skeleton} ${styles.skeletonBalance}`}
                />
                <span
                  className={`${styles.skeleton} ${styles.skeletonAmount}`}
                />
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (error) {
    return (
      <div className={styles.historyWrap}>
        <div className={styles.errorPanel} role="alert">
          <span className={styles.errorPanelTitle}>
            Не удалось загрузить историю операций
          </span>
          <span className={styles.errorPanelText}>{error}</span>
          <button
            type="button"
            className={styles.panelBtnPrimary}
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
      <div className={styles.emptyPanel}>
        <h3 className={styles.emptyPanelTitle}>История пуста</h3>
        <p className={styles.emptyPanelText}>
          Здесь появятся начисления за мероприятия, победы в турнирах и покупки
          в магазине за баллы. Запишитесь на первое событие, чтобы открыть
          баланс.
        </p>
        <Link to="/events" className={styles.panelBtnSecondary}>
          Заработать баллы
        </Link>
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
    const monthLabel =
      month !== "all"
        ? month === "semester"
          ? " в этом семестре"
          : ` в ${monthKeyToLabel(month)}`
        : "";
    return (
      <div className={styles.emptyPanel}>
        <h3 className={styles.emptyPanelTitle}>
          Нет {filterLabel}
          {monthLabel}
        </h3>
        <p className={styles.emptyPanelText}>
          {filter === "expense"
            ? "Списаний за этот период не было — вы ещё не обменивали баллы в магазине."
            : filter === "income"
              ? "Начислений за этот период не было — баллы появятся после участия в мероприятии."
              : "Под выбранный фильтр ничего не подошло."}
        </p>
        <button
          type="button"
          className={styles.panelBtnPrimary}
          onClick={onResetFilters}
        >
          <Retry size={13} />
          Сбросить фильтры
        </button>
      </div>
    );
  }

  return (
    <div className={styles.historyWrap}>
      {/* Мини-тулбар раскрытия: живой счётчик + «Открыть все» (§6) */}
      {expandableIds.length > 0 && (
        <div className={styles.detailsBar}>
          <span className={styles.detailsCounter} aria-live="polite">
            Открыто деталей: {openCount} из {expandableIds.length}
          </span>
          <button
            type="button"
            className={styles.detailsBtn}
            onClick={() =>
              onSetExpandedIds?.(allOpen ? new Set() : new Set(expandableIds))
            }
          >
            {allOpen ? "Свернуть все" : "Открыть все"}
          </button>
        </div>
      )}

      {dayGroups.map((group, gi) => {
        const groupMonth = group.key.slice(0, 7);
        const prevMonth = gi > 0 ? dayGroups[gi - 1].key.slice(0, 7) : null;
        const showMonthDivider = prevMonth !== groupMonth;
        const rel = group.date ? relativeDayLabel(group.date) : null;
        return (
          <React.Fragment key={group.key}>
            {showMonthDivider && (
              <div className={styles.monthDivider} aria-hidden="true">
                <span className={styles.monthDividerLabel}>
                  {monthKeyToLabel(groupMonth)}
                </span>
              </div>
            )}
            <div className={styles.dayGroup}>
              <div className={styles.dayHeader} role="heading" aria-level={3}>
                <span className={styles.dayHeaderLeft}>
                  <span className={styles.dayHeaderDate}>
                    {group.date ? formatDayLabel(group.date) : "Без даты"}
                  </span>
                  {rel && <span className={styles.dayChip}>{rel}</span>}
                </span>
                <span className={styles.dayHeaderMeta}>
                  <span
                    className={`${styles.dayNet} ${
                      group.daySum > 0
                        ? styles.dayNetPositive
                        : group.daySum < 0
                          ? styles.dayNetNegative
                          : ""
                    }`}
                  >
                    {formatDelta(group.daySum)}
                  </span>
                  <span className={styles.dayHeaderCount}>
                    · {group.ops.length} {operationsWord(group.ops.length)}
                  </span>
                </span>
              </div>
              <ul className={styles.opsList}>
                {group.ops.map((item) => (
                  <OperationRow
                    key={item.id}
                    item={item}
                    mode={rowMode(item)}
                    isOpen={expandedSet.has(item.id)}
                    onToggle={toggleExpand}
                    orderDetail={
                      item.cls.order ? orderDetails[item.cls.order.id] : null
                    }
                  />
                ))}
              </ul>
            </div>
          </React.Fragment>
        );
      })}

      {/* Pager + skeleton-строки при подгрузке (§6) */}
      {loading && !initialLoad && (
        <ul className={styles.opsList} aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <li key={`sk-${i}`} className={styles.opItem}>
              <div className={styles.opRow}>
                <span className={`${styles.skeleton} ${styles.opGlyph}`} />
                <div className={styles.opMain}>
                  <span
                    className={`${styles.skeleton} ${styles.skeletonLine} ${styles.skeletonLineMedium}`}
                  />
                  <span
                    className={`${styles.skeleton} ${styles.skeletonLine} ${styles.skeletonLineThin} ${styles.skeletonLineShort}`}
                  />
                </div>
                <span
                  className={`${styles.skeleton} ${styles.skeletonBalance}`}
                />
                <span
                  className={`${styles.skeleton} ${styles.skeletonAmount}`}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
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
            <>Показать ещё {pageSize}</>
          )}
        </button>
      )}

      {/* Уровень 4: итоги диапазона — по текущему фильтру (§4) */}
      {!hasMore && visible.length > 0 && (
        <div className={styles.rangeTotals}>
          <span className={styles.rangeTotalsLine}>
            {rangeTotals.count.toLocaleString("ru-RU")}{" "}
            {operationsWord(rangeTotals.count)} · заработано{" "}
            <span className={styles.totalsPos}>
              {formatDelta(rangeTotals.earned)}
            </span>{" "}
            · потрачено{" "}
            <span className={styles.totalsNeg}>
              {formatDelta(-rangeTotals.spent)}
            </span>
          </span>
          <span className={styles.rangeFootnote}>
            Баллы клуба тратятся в магазине; бонус зачёта физ-ры идёт отдельным
            кошельком на кафедру ФФК и не тратится.
          </span>
        </div>
      )}
    </div>
  );
};

export default PointsHistory;
