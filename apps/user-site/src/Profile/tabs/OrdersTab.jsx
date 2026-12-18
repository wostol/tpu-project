import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { imageUrl } from "../../config";
import cap from "../../image/cap.png";
import styles from "./OrdersTab.module.css";
import { useProfileData } from "../ProfileDataContext";
import { pluralizePoints } from "./pointsUtils";
import {
  ShoppingBag,
  Location,
  ChevronDown,
  Check,
  X,
  ArrowRight,
  Calendar,
  Retry,
} from "./icons";

/*
 * Вкладка «Заказы» — квитанция с перфорацией и степпером статуса.
 *
 * Текущий заказ = receipt-карточка: шапка с номером и суммой, перфорация
 * между обложкой и телом, обложка со стопкой мини-карточек (+N), статус-
 * степпер (Оформлен → В обработке → Подготовка → Готов → Получен), точка
 * выдачи = адрес клуба. На мобильном степпер вертикальный.
 *
 * История = компактные десатурированные строки, раскрываются в полную
 * карточку с деталями (дата, позиции, статус, сумма, признак архива).
 *
 * Тоны: ожидание — steel, готов — green с пульсом 2 с, закрыт — серый,
 * отмена/возврат — red.
 *
 * Заказы берутся из ProfileDataContext (useProfileData) — пропсы не нужны.
 */

const statusLabels = {
  cart: "Оформлен",
  pending: "Оформлен",
  processing: "В обработке",
  preparing: "Подготовка",
  ready: "Готов к выдаче",
  picked_up: "Получен",
  completed: "Завершён",
  cancelled: "Отменён",
  refunded: "Возврат",
};

const FINISHED_STATUSES = ["picked_up", "completed", "cancelled", "refunded"];

const STEPS = [
  { key: "created", label: "Оформлен", statuses: ["cart", "pending"] },
  { key: "processing", label: "В обработке", statuses: ["processing"] },
  { key: "preparing", label: "Подготовка", statuses: ["preparing"] },
  { key: "ready", label: "Готов", statuses: ["ready"] },
  { key: "received", label: "Получен", statuses: ["picked_up", "completed"] },
];

const PICKUP_ADDRESS_FALLBACK =
  "пр. Ленина 30, корпус 1, каб. 1 (Клуб «Сибирские Львы», ТПУ)";

const getCurrentStep = (status) => {
  const idx = STEPS.findIndex((s) => s.statuses.includes(status));
  return idx;
};

const isCancelled = (status) => status === "cancelled" || status === "refunded";

const formatPoints = (n) => Number(n).toLocaleString("ru-RU");

/* Русское склонение для слов, отличных от «балл». */
const pluralizeRu = (n, one, few, many) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
};

const positionsWord = (n) => pluralizeRu(n, "позиция", "позиции", "позиций");

const OrdersTab = () => {
  const { orders, ordersError, refreshOrders } = useProfileData();
  const [expandedId, setExpandedId] = useState(null);
  const [retrying, setRetrying] = useState(false);

  const toggleExpand = (id) =>
    setExpandedId((prev) => (prev === id ? null : id));

  const lists = useMemo(() => {
    const safe = Array.isArray(orders) ? orders : [];
    return {
      current: safe.filter((o) => !FINISHED_STATUSES.includes(o.status)),
      history: safe.filter((o) => FINISHED_STATUSES.includes(o.status)),
    };
  }, [orders]);

  const handleRetry = async () => {
    setRetrying(true);
    await refreshOrders?.();
    setRetrying(false);
  };

  if (!orders || orders.length === 0) {
    return (
      <div className={styles.ordersTab}>
        {ordersError ? (
          <div className={styles.retryBar} role="alert">
            <span className={styles.retryBarIcon}>
              <Retry size={16} />
            </span>
            <span>Не удалось загрузить заказы: {ordersError}</span>
            <button
              type="button"
              className={styles.retryBtn}
              onClick={handleRetry}
              disabled={retrying}
            >
              <Retry size={13} />
              {retrying ? "Загрузка…" : "Повторить"}
            </button>
          </div>
        ) : (
          <div className={styles.ordersEmpty}>
            <h2 className={styles.ordersEmptyTitle}>Заказов пока нет</h2>
            <p className={styles.ordersEmptyText}>
              Оформите первый заказ в магазине за баллы — он появится здесь со
              статусом и точкой выдачи в клубе.
            </p>
            <Link to="/shop" className={styles.ordersEmptyCta}>
              Перейти в магазин
              <ArrowRight size={14} />
            </Link>
          </div>
        )}
      </div>
    );
  }

  const renderReceipt = (order) => {
    const cover = imageUrl(order.coverImage) || cap;
    const extra = Math.max(Number(order.itemsCount) - 1, 0);
    const currentStepIdx = getCurrentStep(order.status);
    const cancelled = isCancelled(order.status);

    return (
      <article
        key={order.id}
        className={styles.receipt}
        aria-label={`Заказ номер ${order.id}`}
      >
        <header className={styles.receiptHeader}>
          <span className={styles.receiptNumber}>
            <span className={styles.receiptNumberHash}>№</span>
            {order.id}
          </span>
          <span className={styles.receiptHeaderAmount}>
            −{formatPoints(order.totalPoints)}{" "}
            {pluralizePoints(order.totalPoints)}
          </span>
        </header>

        <div className={styles.receiptLeft}>
          <div className={styles.coverStack}>
            {extra > 0 && (
              <div
                className={`${styles.coverStackExtra} ${styles.coverStackExtra2}`}
                aria-hidden="true"
              />
            )}
            {extra > 0 && (
              <div className={styles.coverStackExtra} aria-hidden="true" />
            )}
            <div className={styles.coverStackMain}>
              <img
                src={cover}
                alt={order.coverName || "Товар заказа"}
                className={styles.coverStackImg}
                loading="lazy"
              />
            </div>
            {extra > 0 && (
              <span
                className={styles.coverPlus}
                aria-label={`и ещё ${extra} позиций`}
              >
                +{extra}
              </span>
            )}
          </div>
        </div>

        <div className={styles.receiptRight}>
          <div>
            <h3 className={styles.receiptTitle}>
              {order.coverName || "Заказ"}
            </h3>
            {extra > 0 && (
              <p className={styles.receiptSubtitle}>
                и ещё {extra} {positionsWord(extra)}
              </p>
            )}
          </div>

          <div className={styles.receiptMeta}>
            <span className={styles.receiptMetaItem}>
              <span className={styles.receiptMetaIcon}>
                <Calendar size={13} />
              </span>
              {order.date}
              {order.time ? `, ${order.time}` : ""}
            </span>
            <span className={styles.receiptMetaItem}>
              <span className={styles.receiptMetaIcon}>
                <ShoppingBag size={13} />
              </span>
              {order.itemsCount} {positionsWord(order.itemsCount)}
            </span>
          </div>

          {cancelled ? (
            <div className={styles.cancelledBlock}>
              <X size={14} />
              {statusLabels[order.status]}
              {order.status === "refunded" &&
                ` — ${formatPoints(order.totalPoints)} ${pluralizePoints(order.totalPoints)} вернулись на баланс`}
            </div>
          ) : (
            <>
              <ol
                className={styles.statusStepper}
                aria-label={`Статус заказа: ${statusLabels[order.status]}`}
              >
                {STEPS.map((step, idx) => {
                  const isDone = idx < currentStepIdx;
                  const isCurrent = idx === currentStepIdx;
                  const isCurrentReady = isCurrent && order.status === "ready";
                  const isPending = idx > currentStepIdx;
                  const cls = `${styles.statusStep} ${
                    isDone
                      ? styles.statusStepDone
                      : isCurrent
                        ? isCurrentReady
                          ? `${styles.statusStepCurrent} ${styles.statusStepCurrentReady}`
                          : styles.statusStepCurrent
                        : styles.statusStepPending
                  }`;
                  return (
                    <li key={step.key} className={cls}>
                      <span className={styles.statusStepDot} aria-hidden="true">
                        {isDone || isCurrent ? <Check size={10} /> : null}
                      </span>
                      <span className={styles.statusStepLabel}>
                        {step.label}
                      </span>
                    </li>
                  );
                })}
              </ol>

              <div className={styles.pickupPoint}>
                <span className={styles.pickupPointIcon}>
                  <Location size={14} />
                </span>
                <span>
                  <span className={styles.pickupPointLabel}>Точка выдачи</span>
                  <br />
                  <span className={styles.pickupPointAddress}>
                    {/* Снапшот заказа из API (спека §4), не подставный адрес */}
                    {order.pickupAddress || PICKUP_ADDRESS_FALLBACK}
                  </span>
                </span>
              </div>
            </>
          )}

          <Link to={`/profile/orders/${order.id}`} className={styles.panelLink}>
            Открыть заказ
            <ArrowRight size={13} />
          </Link>
        </div>
      </article>
    );
  };

  const renderHistoryRow = (order) => {
    const cover = imageUrl(order.coverImage) || cap;
    const extra = Math.max(Number(order.itemsCount) - 1, 0);
    const isOpen = expandedId === order.id;
    const cancelled = isCancelled(order.status);

    let statusClass = styles.historyRowStatusClosed;
    if (order.status === "ready") statusClass = styles.historyRowStatusReady;
    else if (cancelled) statusClass = styles.historyRowStatusCancelled;
    else if (
      ["cart", "pending", "processing", "preparing"].includes(order.status)
    )
      statusClass = styles.historyRowStatusWaiting;

    let amountClass = styles.historyRowAmount;
    if (order.status === "refunded")
      amountClass = styles.historyRowAmountRefund;
    else if (!cancelled) amountClass = styles.historyRowAmountNegative;

    return (
      <React.Fragment key={order.id}>
        <div
          className={styles.historyRow}
          role="button"
          tabIndex={0}
          aria-expanded={isOpen}
          aria-controls={`history-detail-${order.id}`}
          onClick={() => toggleExpand(order.id)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              toggleExpand(order.id);
            }
          }}
        >
          <div className={styles.historyRowCover}>
            <img
              src={cover}
              alt=""
              className={styles.historyRowCoverImg}
              loading="lazy"
            />
          </div>
          <div className={styles.historyRowTitle}>
            <span className={styles.historyRowName}>
              Заказ №{order.id}
              {extra > 0 && ` · ${order.coverName || "товар"} +${extra}`}
            </span>
            <span className={styles.historyRowDate}>
              {order.date}
              {order.time ? ` · ${order.time}` : ""}
            </span>
          </div>
          <span className={`${styles.historyRowStatus} ${statusClass}`}>
            {statusLabels[order.status] || order.status}
          </span>
          <span className={`${styles.historyRowAmount} ${amountClass}`}>
            {order.status === "refunded" ? "+" : "−"}
            {formatPoints(order.totalPoints)}
          </span>
          <span
            className={`${styles.historyExpandIcon} ${
              isOpen ? styles.historyExpandIconOpen : ""
            }`}
            aria-hidden="true"
          >
            <ChevronDown size={14} />
          </span>
        </div>
        {isOpen && (
          <div
            id={`history-detail-${order.id}`}
            className={styles.historyDetail}
          >
            <div className={styles.historyDetailCell}>
              <span className={styles.historyDetailLabel}>Дата</span>
              <span className={styles.historyDetailValue}>
                {order.date}
                {order.time ? ` ${order.time}` : ""}
              </span>
            </div>
            <div className={styles.historyDetailCell}>
              <span className={styles.historyDetailLabel}>Позиций</span>
              <span className={styles.historyDetailValue}>
                {order.itemsCount}
              </span>
            </div>
            <div className={styles.historyDetailCell}>
              <span className={styles.historyDetailLabel}>Статус</span>
              <span className={styles.historyDetailValue}>
                {statusLabels[order.status] || order.status}
              </span>
            </div>
            <div className={styles.historyDetailCell}>
              <span className={styles.historyDetailLabel}>Сумма</span>
              <span className={styles.historyDetailValue}>
                {order.status === "refunded" ? "+" : "−"}
                {formatPoints(order.totalPoints)}{" "}
                {pluralizePoints(order.totalPoints)}
              </span>
            </div>
            <div className={styles.historyDetailCellFull}>
              <Link
                to={`/profile/orders/${order.id}`}
                className={styles.panelLink}
              >
                Открыть заказ
                <ArrowRight size={13} />
              </Link>
            </div>
          </div>
        )}
      </React.Fragment>
    );
  };

  return (
    <div className={styles.ordersTab}>
      {ordersError && (
        <div className={styles.retryBar} role="alert">
          <span className={styles.retryBarIcon}>
            <Retry size={16} />
          </span>
          <span>Заказы могли не обновиться: {ordersError}</span>
          <button
            type="button"
            className={styles.retryBtn}
            onClick={handleRetry}
            disabled={retrying}
          >
            <Retry size={13} />
            {retrying ? "Загрузка…" : "Повторить"}
          </button>
        </div>
      )}
      <section className={styles.ordersSection} aria-label="Текущие заказы">
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>
            Текущие
            <span className={styles.ordersCount}>{lists.current.length}</span>
          </h2>
        </div>
        {lists.current.length === 0 ? (
          <p className={styles.ordersHint}>
            Активных заказов нет. Оформите заказ в магазине — он появится здесь
            со своим статусом и точкой выдачи.
          </p>
        ) : (
          lists.current.map(renderReceipt)
        )}
      </section>

      <section className={styles.ordersSection} aria-label="История заказов">
        <div className={styles.sectionHeader}>
          <h2 className={styles.sectionTitle}>
            История
            <span className={styles.ordersCount}>{lists.history.length}</span>
          </h2>
        </div>
        {lists.history.length === 0 ? (
          <p className={styles.ordersHint}>
            Завершённые, полученные и отменённые заказы появятся здесь
            компактным списком — строка раскроется в полную карточку.
          </p>
        ) : (
          <div className={styles.historyList}>
            {lists.history.map(renderHistoryRow)}
          </div>
        )}
      </section>
    </div>
  );
};

export default OrdersTab;
