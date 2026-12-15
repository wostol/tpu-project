import React, { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { imageUrl } from "../../config";
import cap from "../../image/cap.png";
import styles from "./OrdersTab.module.css";
import { useProfileData } from "../ProfileDataContext";
import { pluralizePoints } from "./pointsUtils";
import { apiRequest } from "../../auth/apiClient";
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
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import {
  ORDER_STATUS_STEPS,
  FINISHED_ORDER_STATUSES,
  canCancelOrder,
  orderStatusMeta,
  orderStepIndex,
} from "../../lib/statuses";
import { orderNumberText } from "../../lib/format";

/*
 * Вкладка «Заказы» — квитанция и трек (UX-спека, раздел 4).
 *
 * Текущий заказ = receipt-квитанция с перфорацией:
 *   - номер — человекочитаемый order.number («TPU-2026-014»), не raw id;
 *   - степпер — все 6 шагов state machine (pending → processing →
 *     preparing → ready → picked_up → completed);
 *   - точка выдачи — СНАПШОТ заказа (order.pickupAddress), а не константа
 *     клуба (slop: хардкод адреса дублировал справочник и врал для
 *     второй точки выдачи);
 *   - CTA отмены — только из pending (D8: возврат баллов), с причиной;
 *     подтверждение — диалогом (необратимое действие).
 *
 * История = компактные строки, раскрываются в карточку; deep-link
 * ?order=<id> открывает конкретную строку (правило 8 спеки).
 *
 * F2 (P1): ошибка загрузки заказов не глотается — честный стейт с
 * кнопкой повтора (данные и ошибка приходят из контекста профиля).
 *
 * Тоны: ожидание steel, готов — accent с пульсом 2 с, закрыт серый,
 * отмена/возврат red; статусы — из единого словаря lib/statuses.
 */

const STEP_LABELS = {
  pending: "Оформлен",
  processing: "В обработке",
  preparing: "Подготовка",
  ready: "Готов",
  picked_up: "Получен",
  completed: "Завершён",
};

const positionsWord = (n) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return "позиций";
  if (m10 === 1) return "позиция";
  if (m10 >= 2 && m10 <= 4) return "позиции";
  return "позиций";
};

const formatPoints = (n) => Number(n).toLocaleString("ru-RU");

const OrdersTab = () => {
  const { orders, ordersError, reloadOrders } = useProfileData();
  const [searchParams, setSearchParams] = useSearchParams();
  const expandedId = searchParams.get("order");

  const [cancelDialog, setCancelDialog] = useState(null); // order | null
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState(null);

  const toggleExpand = (id) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (String(id) === expandedId) params.delete("order");
        else params.set("order", String(id));
        return params;
      },
      { replace: true },
    );

  const lists = useMemo(() => {
    const safe = Array.isArray(orders) ? orders : [];
    return {
      current: safe.filter((o) => !FINISHED_ORDER_STATUSES.includes(o.status)),
      history: safe.filter((o) => FINISHED_ORDER_STATUSES.includes(o.status)),
    };
  }, [orders]);

  /* Отмена заказа из pending: POST /orders/:id/transition
   * (status=cancelled + причина обязательна — D8/D20, инвариант кода). */
  const confirmCancel = async () => {
    if (!cancelDialog || cancelBusy) return;
    setCancelBusy(true);
    setCancelError(null);
    try {
      await apiRequest(`/orders/${cancelDialog.id}/transition`, {
        method: "POST",
        body: JSON.stringify({
          status: "cancelled",
          reason: cancelReason.trim() || "Отменено пользователем",
        }),
      });
      setCancelDialog(null);
      setCancelReason("");
      await reloadOrders();
    } catch (e) {
      setCancelError(e?.message || "Не удалось отменить заказ");
    } finally {
      setCancelBusy(false);
    }
  };

  /* --- состояния (F2: скелетон / ошибка+retry / пусто / данные) --- */

  if (orders === null) {
    return (
      <div className={styles.ordersTab} aria-busy="true" aria-live="polite">
        <section className={styles.ordersSection} aria-label="Текущие заказы">
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>Текущие</h2>
          </div>
          <div className={styles.ordersSkeleton}>
            {[0, 1].map((i) => (
              <span
                key={i}
                className={`${styles.skeleton} ${styles.skeletonOrderCard}`}
              />
            ))}
          </div>
        </section>
      </div>
    );
  }

  if (ordersError) {
    return (
      <div className={styles.ordersTab}>
        <div className={styles.ordersError} role="alert">
          <p className={styles.ordersErrorText}>
            Не удалось загрузить заказы: {ordersError}
          </p>
          <button
            type="button"
            className={styles.ordersErrorRetry}
            onClick={reloadOrders}
          >
            <Retry size={13} /> Повторить
          </button>
        </div>
      </div>
    );
  }

  if (orders.length === 0) {
    return (
      <div className={styles.ordersTab}>
        <div className={styles.ordersEmpty}>
          <h2 className={styles.ordersEmptyTitle}>Заказов пока нет</h2>
          <p className={styles.ordersEmptyText}>
            Оформите первый заказ в магазине за баллы — он появится здесь со
            статусом и точкой выдачи.
          </p>
          <Link to="/shop" className={styles.ordersEmptyCta}>
            Перейти в магазин
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    );
  }

  const renderReceipt = (order) => {
    const cover = imageUrl(order.coverImage) || cap;
    const extra = Math.max(Number(order.itemsCount) - 1, 0);
    const currentStepIdx = orderStepIndex(order.status);
    const cancelled =
      order.status === "cancelled" || order.status === "refunded";
    const cancellable = canCancelOrder(order.status);

    return (
      <article
        key={order.id}
        className={styles.receipt}
        aria-label={`Заказ ${orderNumberText(order)}`}
      >
        <header className={styles.receiptHeader}>
          <span className={styles.receiptNumber}>
            <span className={styles.receiptNumberHash}>№</span>
            {order.number || order.id}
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
                onError={(e) => {
                  if (e.currentTarget.src !== cap) e.currentTarget.src = cap;
                }}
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
              {orderStatusMeta(order.status).label}
              {order.cancelReason ? ` — ${order.cancelReason}` : ""}
              {order.status === "refunded" &&
                ` · ${formatPoints(order.totalPoints)} ${pluralizePoints(order.totalPoints)} вернулись на баланс`}
            </div>
          ) : (
            <>
              {/* Степпер: все 6 шагов state machine (спека, раздел 4) */}
              <ol
                className={styles.statusStepper}
                aria-label={`Статус заказа: ${orderStatusMeta(order.status).label}`}
              >
                {ORDER_STATUS_STEPS.map((step, idx) => {
                  const isDone = idx < currentStepIdx;
                  const isCurrent = idx === currentStepIdx;
                  const isCurrentReady = isCurrent && order.status === "ready";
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
                    <li key={step} className={cls}>
                      <span className={styles.statusStepDot} aria-hidden="true">
                        {isDone || isCurrent ? <Check size={10} /> : null}
                      </span>
                      <span className={styles.statusStepLabel}>
                        {STEP_LABELS[step]}
                      </span>
                    </li>
                  );
                })}
              </ol>

              {/* Точка выдачи — СНАПШОТ заказа (order.pickupAddress) */}
              <div className={styles.pickupPoint}>
                <span className={styles.pickupPointIcon}>
                  <Location size={14} />
                </span>
                <span>
                  <span className={styles.pickupPointLabel}>Точка выдачи</span>
                  <br />
                  <span className={styles.pickupPointAddress}>
                    {order.pickupAddress || "адрес уточнит администратор"}
                  </span>
                </span>
              </div>

              {/* Отмена — только из pending (D8: возврат баллов) */}
              {cancellable && (
                <button
                  type="button"
                  className={styles.cancelBtn}
                  onClick={() => {
                    setCancelError(null);
                    setCancelReason("");
                    setCancelDialog(order);
                  }}
                >
                  Отменить заказ
                </button>
              )}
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
    const isOpen = String(order.id) === expandedId;
    const cancelled =
      order.status === "cancelled" || order.status === "refunded";
    const meta = orderStatusMeta(order.status);

    let statusClass = styles.historyRowStatusClosed;
    if (order.status === "ready") statusClass = styles.historyRowStatusReady;
    else if (cancelled) statusClass = styles.historyRowStatusCancelled;
    else if (["pending", "processing", "preparing"].includes(order.status))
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
              onError={(e) => {
                if (e.currentTarget.src !== cap) e.currentTarget.src = cap;
              }}
            />
          </div>
          <div className={styles.historyRowTitle}>
            <span className={styles.historyRowName}>
              {orderNumberText(order)}
              {extra > 0 && ` · ${order.coverName || "товар"} +${extra}`}
            </span>
            <span className={styles.historyRowDate}>
              {order.date}
              {order.time ? ` · ${order.time}` : ""}
            </span>
          </div>
          <span className={`${styles.historyRowStatus} ${statusClass}`}>
            {meta.label}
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
              <span className={styles.historyDetailValue}>{meta.label}</span>
            </div>
            <div className={styles.historyDetailCell}>
              <span className={styles.historyDetailLabel}>Сумма</span>
              <span className={styles.historyDetailValue}>
                {order.status === "refunded" ? "+" : "−"}
                {formatPoints(order.totalPoints)}{" "}
                {pluralizePoints(order.totalPoints)}
              </span>
            </div>
            {order.cancelReason && (
              <div
                className={styles.historyDetailCell}
                style={{ gridColumn: "1 / -1" }}
              >
                <span className={styles.historyDetailLabel}>Причина</span>
                <span className={styles.historyDetailValue}>
                  {order.cancelReason}
                </span>
              </div>
            )}
            <div
              className={styles.historyDetailCell}
              style={{ gridColumn: "1 / -1" }}
            >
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

      {/* Подтверждение отмены: причина обязательна (D8), действие
          необратимо — поэтому диалог, а не undo-тост. */}
      <ConfirmDialog
        isOpen={cancelDialog !== null}
        title="Отмена заказа"
        destructive
        message={
          cancelDialog ? (
            <>
              <p className={styles.cancelDialogText}>
                Отменить заказ {orderNumberText(cancelDialog)}? Баллы (
                {formatPoints(cancelDialog.totalPoints)}{" "}
                {pluralizePoints(cancelDialog.totalPoints)}) вернутся на баланс.
              </p>
              <label
                className={styles.cancelReasonLabel}
                htmlFor="order-cancel-reason"
              >
                Причина (запишется в историю заказа)
              </label>
              <input
                id="order-cancel-reason"
                type="text"
                className={styles.cancelReasonInput}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Например: передумал, ошибся с размером"
                maxLength={500}
              />
              {cancelError && (
                <p className={styles.cancelErrorText} role="alert">
                  {cancelError}
                </p>
              )}
            </>
          ) : null
        }
        onConfirm={confirmCancel}
        onCancel={() => {
          setCancelDialog(null);
          setCancelError(null);
        }}
        confirmText={cancelBusy ? "Отменяем…" : "Отменить заказ"}
        cancelText="Оставить"
        isLoading={cancelBusy}
      />
    </div>
  );
};

export default OrdersTab;
