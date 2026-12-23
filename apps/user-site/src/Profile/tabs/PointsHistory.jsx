import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./PointsHistory.module.css";
import { apiRequest } from "../../auth/apiClient";
import { useProfileData } from "../ProfileDataContext";
import Modal from "../../components/ui/Modal";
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
 *   - три тона поверхности: полоса дня (ground) / строка (panel);
 *   - фиксированные правые колонки (баланс 120px / дельта 96px / хвост
 *     24px) + tabular-nums — числа стоят по колонкам;
 *   - дата группы с годом + относительный чип («сегодня», «вчера»);
 *     разделитель месяцев при смене месяца;
 *   - дельта строки: green-11/red-11, знак всегда явный, минус U+2212;
 *   - титул = ОБЪЕКТ («Футболка „Сибирские львы“»), контекст — в
 *     подзаголовке.
 *
 * Уровень 3 — модалка «Детали операции» (аудит профиля, пожелание
 * владельца): ЛЮБАЯ строка ленджера открывает окно с полным контекстом
 * операции. Раньше у призовых/наградных начислений («Приз: «Кубок» (2
 * место)», «Победа: …») не было ни раскрытия, ни окна — они не
 * распознавались парсером reason и падали в «generic». Теперь:
 *   - событие, результат/место и формат участия (команда «…» /
 *     индивидуально / болельщик / сборная) — из контекста регистрации,
 *     который бэкенд прикладывает к строке журнала;
 *   - разбивка (база + бонусы) — из reason живого скоринга;
 *   - у покупок — состав заказа (ленивый GET /profile/orders/:id);
 *   - у физ-ры — расчёт: база × коэффициент → +N в зачёт;
 *   - поле «Источник» УДАЛЕНО по решению владельца: источник
 *     начисления/списания пользователю знать не нужно.
 *
 * Прочее:
 *   - бегущий баланс по ДВУМ кошелькам (withRunningBalances);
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

const DetailCell = ({ label, children }) => (
  <div className={styles.opDetailCell}>
    <span className={styles.opDetailLabel}>{label}</span>
    <span className={styles.opDetailValue}>{children}</span>
  </div>
);

/* ── Модалка «Детали операции» ─────────────────────────────────────── */
const OperationDetailModal = ({ item, orderDetail, onClose }) => {
  const points = Number(item.points) || 0;
  const c = item.cls;
  const Glyph = GLYPHS[c.icon] || Star;
  const d = new Date(item.createdAt);
  const validDate = !Number.isNaN(d.getTime());
  const dateLabel = validDate ? formatDayLabel(d) : "—";
  const time = validDate
    ? d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })
    : "—";
  const balanceBefore = item.balanceAfter - points;
  const signClass =
    points > 0
      ? styles.opAmountPositive
      : points < 0
        ? styles.opAmountNegative
        : styles.opAmountZero;

  // Состав заказа подтягивается лениво (см. useEffect в PointsHistory).
  const items =
    orderDetail?.status === "ready" ? orderDetail.data?.items : null;

  // Физ-ра: коэффициент либо из parsePhysEdReason (сид: «дублирование 10%»),
  // либо доля бонуса от базы родительской операции.
  const physCoef =
    c.kind === "physed" && c.physBase > 0 && c.physBonus != null
      ? Math.round((c.physBonus / c.physBase) * 100)
      : (c.physCoef ?? null);

  return (
    <Modal isOpen onClose={onClose} title={c.title} size="default">
      <div className={styles.modalBody}>
        {/* Сводка: глиф типа + дельта + кошелёк */}
        <div className={styles.modalSummary}>
          <span className={styles.modalGlyph} aria-hidden="true">
            <Glyph size={20} />
          </span>
          <span className={`${styles.modalDelta} ${signClass}`}>
            {formatDelta(points)}
          </span>
          <span className={styles.modalWallet}>
            {c.wallet === "physed" ? "в зачёт физ-ры" : "баллы клуба"}
          </span>
        </div>

        {/* Мета-сетка: время, тип и №, кошелёк. Источника НЕТ — удалён
            по решению владельца (пользователю не нужно знать, кем
            начислено/списано). */}
        <div className={styles.modalGrid}>
          <DetailCell label="Дата">
            <Clock size={12} /> {dateLabel}
          </DetailCell>
          <DetailCell label="Время">{time}</DetailCell>
          <DetailCell label="Тип и №">
            {TYPE_LABELS[c.kind]} · №{`\u00A0`}
            {item.id}
          </DetailCell>
          <DetailCell label="Кошелёк">
            {c.wallet === "physed" ? "Физ-ра" : "Клуб"}
          </DetailCell>
        </div>

        {/* Контекст мероприятия — ключевой блок по пожеланию владельца:
            что за событие, какой результат, командно или индивидуально. */}
        {c.kind === "event" && (
          <section className={styles.modalSection}>
            <h3 className={styles.modalSectionTitle}>Мероприятие</h3>
            <div className={styles.modalRows}>
              <div className={styles.modalRow}>
                <span className={styles.opDetailLabel}>Событие</span>
                <span className={styles.modalEventTitle}>
                  {c.eventTitle || c.title}
                </span>
              </div>
              {c.resultLabel && (
                <div className={styles.modalRow}>
                  <span className={styles.opDetailLabel}>Результат</span>
                  <span className={styles.modalRowValue}>{c.resultLabel}</span>
                </div>
              )}
              {c.participation && (
                <div className={styles.modalRow}>
                  <span className={styles.opDetailLabel}>Формат участия</span>
                  <span className={styles.modalRowValue}>
                    {c.participation.label}
                  </span>
                </div>
              )}
              {c.breakdown && (
                <div className={styles.modalRow}>
                  <span className={styles.opDetailLabel}>Разбивка</span>
                  <span className={styles.modalRowValue}>
                    {c.breakdown
                      .map((b) => `${b.label} ${formatDelta(b.points)}`)
                      .join(" · ")}
                  </span>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Состав заказа — лениво подтягивается при открытии модалки */}
        {(c.kind === "purchase" || c.kind === "refund") && (
          <section className={styles.modalSection}>
            <h3 className={styles.modalSectionTitle}>Заказ</h3>
            {orderDetail?.status === "loading" ? (
              <p className={styles.modalHint}>Загружаем состав заказа…</p>
            ) : orderDetail?.status === "error" ? (
              <p className={styles.modalHint}>
                Состав заказа не загрузился — проверьте подключение.
              </p>
            ) : items && items.length > 0 ? (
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
            ) : (
              <p className={styles.modalHint}>
                Состав заказа доступен на странице заказа.
              </p>
            )}
          </section>
        )}

        {/* Физ-ра: расчёт с коэффициентом — «много доп. информации»,
            которую владелец просил сохранить. */}
        {c.kind === "physed" && (
          <section className={styles.modalSection}>
            <h3 className={styles.modalSectionTitle}>Расчёт</h3>
            <div className={styles.modalRows}>
              <div className={styles.modalRow}>
                <span className={styles.opDetailLabel}>Операция-источник</span>
                <span className={styles.modalRowValue}>
                  {c.physParent || c.eventTitle || "зачёт по физ-ре"}
                </span>
              </div>
              <div className={styles.modalRow}>
                <span className={styles.opDetailLabel}>Формула</span>
                <span className={styles.modalRowValue}>
                  {c.physBase != null && physCoef != null
                    ? `база ${formatPoints(c.physBase)} × ≈${physCoef}% → +${formatPoints(c.physBonus ?? points)} в зачёт`
                    : `+${formatPoints(c.physBonus ?? points)} в зачёт по физической культуре`}
                </span>
              </div>
              {c.participation && (
                <div className={styles.modalRow}>
                  <span className={styles.opDetailLabel}>Формат участия</span>
                  <span className={styles.modalRowValue}>
                    {c.participation.label}
                  </span>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Причина — полная строка журнала из БД */}
        <section className={styles.modalSection}>
          <h3 className={styles.modalSectionTitle}>Запись журнала</h3>
          <div className={styles.modalRow}>
            <span className={styles.opDetailLabel}>Причина</span>
            <span className={styles.opDetailReason}>{item.reason || "—"}</span>
          </div>
          <div className={styles.modalRow}>
            <span className={styles.opDetailLabel}>
              {c.wallet === "physed" ? "В зачёте после" : "Баланс после"}
            </span>
            <span className={styles.balancePair}>
              {formatPoints(balanceBefore)}
              <ArrowRight size={12} />
              {formatPoints(item.balanceAfter)}
            </span>
          </div>
        </section>

        {/* Диплинки: событие/заказ, если связь известна */}
        {(c.eventId || c.orderLink) && (
          <div className={styles.modalLinks}>
            {c.orderLink && (
              <Link
                to={`/profile/orders/${c.orderLink}`}
                className={styles.detailLink}
                onClick={onClose}
              >
                Открыть заказ
              </Link>
            )}
            {c.eventId && (
              <Link
                to={`/event/${c.eventId}`}
                className={styles.detailLink}
                onClick={onClose}
              >
                Открыть событие
              </Link>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

/* ── Строка ленджера ───────────────────────────────────────────────── */
const OperationRow = ({ item, onOpen }) => {
  const points = Number(item.points) || 0;
  const c = item.cls;
  const Glyph = GLYPHS[c.icon] || Star;
  const signClass =
    points > 0
      ? styles.opAmountPositive
      : points < 0
        ? styles.opAmountNegative
        : styles.opAmountZero;

  return (
    <li className={styles.opItem}>
      <div
        className={styles.opRow}
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        onClick={() => onOpen(item.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onOpen(item.id);
          }
        }}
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
        <span className={styles.opTail} aria-hidden="true">
          <ChevronDown size={16} className={styles.opChevron} />
        </span>
      </div>
    </li>
  );
};

const PointsHistory = ({
  pageSize = 10,
  filter = "all",
  month = "all",
  wallet = "all",
  query = "",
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
  const [detailId, setDetailId] = useState(null);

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

  /* Модалка: выбранная операция + ленивая догрузка состава заказа. */
  const detailItem = useMemo(
    () => visible.find((it) => it.id === detailId) || null,
    [visible, detailId],
  );
  const detailOrder = detailItem?.cls.order
    ? orderDetails[detailItem.cls.order.id]
    : null;

  useEffect(() => {
    if (!detailItem) return undefined;
    const c = detailItem.cls;
    if (
      (c.kind === "purchase" || c.kind === "refund") &&
      c.order &&
      !orderDetails[c.order.id]
    ) {
      const id = c.order.id;
      setOrderDetails((prev) =>
        prev[id] ? prev : { ...prev, [id]: { status: "loading" } },
      );
      apiRequest(`/profile/orders/${id}`)
        .then((data) =>
          setOrderDetails((prev) => ({
            ...prev,
            [id]: { status: "ready", data },
          })),
        )
        .catch(() =>
          setOrderDetails((prev) => ({ ...prev, [id]: { status: "error" } })),
        );
    }
    return undefined;
  }, [detailItem, orderDetails]);

  /* Статистика наверх (тулбар PointsTab): счётчики по зоне
     месяц+кошелёк+поиск (без типа), месяцы для селекта (из всех
     загруженных), видимая строка live-региона. */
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
                    onOpen={setDetailId}
                  />
                ))}
              </ul>
            </div>
          </React.Fragment>
        );
      })}

      {/* Модалка «Детали операции» */}
      {detailItem && (
        <OperationDetailModal
          item={detailItem}
          orderDetail={detailOrder}
          onClose={() => setDetailId(null)}
        />
      )}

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
