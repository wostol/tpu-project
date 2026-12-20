import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../../auth/apiClient";
import { imageUrl } from "../../config";
import cap from "../../image/cap.png";
import styles from "./OrdersTab.module.css";
import { useProfileData } from "../ProfileDataContext";
import { pluralizePoints } from "./pointsUtils";
// Словарь статусов — один источник (lib/orderStatus.js), 5 статусов
// новой БД: pending → preparing → ready → completed; cancelled — исход.
// statusLabel() предпочитает statusName из ответа API (С7 аудита).
import {
  statusLabel,
  statusTone,
  ORDER_MILESTONES,
  milestoneIndex,
  isTerminalStatus,
  isCancelledStatus,
  canCancelOrder,
} from "../../lib/orderStatus";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
// Иконки — только функциональные (стрелки, Check степпера, Retry):
// декоративные глифы у меток убраны вместе с SVG-избытком (ревью табов).
import { ChevronDown, Check, ArrowRight, Retry } from "./icons";
import useTabEntrance from "./useTabEntrance";

/*
 * Вкладка «Заказы» — квитанция с перфорацией и степпером статуса.
 *
 * Контракт нового бэкенда (миграция simplify_order_statuses, 5 статусов):
 *   GET /api/profile/orders → [{ id, number, status, statusName, date,
 *     time, totalPoints, itemsCount, coverImage, coverName,
 *     pickupAddress, cancelReason, pickupCode }] — pickupCode приходит
 *     только пока заказ ждёт в точке выдачи (ready).
 *   POST /api/orders/:id/cancel { reason } — студент отменяет только из
 *     pending (вопрос 3 аудита); баллы возвращаются, остатки
 *     восстанавливаются. Причина обязательна (D8).
 *
 * Текущий заказ = receipt-карточка: шапка со сквозным номером
 * (TPU-2026-0001) и суммой, перфорация, обложка со стопкой мини-карточек
 * (+N), статус-степпер 1:1 с ЖЦ (Оформлен → Готовится → Готов к выдаче
 * → Получен), код получения и точка выдачи — из данных заказа
 * (pickupAddress — снапшот на момент оформления, D17).
 *
 * История = компактные строки, раскрываются в карточку с деталями.
 *
 * Честные состояния (F2): null → скелетон (а не мигание «пусто»),
 * ошибка → плашка с повтором, отмена → диалог с причиной.
 */

/* Запасной адрес, если у заказа нет снапшота pickupAddress (старые
 * заказы до D17): точка выдачи клуба. */
const FALLBACK_PICKUP_ADDRESS =
  "пр. Ленина 30, корпус 1, каб. 1 (Клуб «Сибирские Львы», ТПУ)";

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

/* «TPU-2026-0001» для шапки квитанции; старым заказам без number
 * показываем id, чтобы строка не пустовала. */
const orderNumber = (order) =>
  order.number || (order.id != null ? `№ ${order.id}` : "—");

const OrdersTab = () => {
  const { orders, ordersError, reloadOrders, refreshProfile } =
    useProfileData();
  const entranceRef = useTabEntrance();
  // История раскрывается мультивременно (ревью): сколько угодно карточек
  // сразу — Set открытых id вместо одного active id.
  const [expandedIds, setExpandedIds] = useState(() => new Set());

  /* ── Отмена заказа из pending (D8: причина обязательна) ─────────── */
  const [cancelDialogId, setCancelDialogId] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState(null);
  const [cancelling, setCancelling] = useState(false);

  const openCancelDialog = (order) => {
    setCancelDialogId(order.id);
    setCancelReason("");
    setCancelError(null);
  };

  const closeCancelDialog = () => {
    if (cancelling) return;
    setCancelDialogId(null);
    setCancelReason("");
    setCancelError(null);
  };

  const submitCancel = async () => {
    const reason = cancelReason.trim();
    if (reason.length < 3) {
      setCancelError("Укажите причину отмены (минимум 3 символа)");
      return;
    }
    setCancelling(true);
    setCancelError(null);
    try {
      await apiRequest(`/orders/${cancelDialogId}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      setCancelDialogId(null);
      setCancelReason("");
      // Баллы вернулись на баланс — обновляем и список, и профиль.
      await Promise.allSettled([reloadOrders(), refreshProfile()]);
    } catch (err) {
      // 400 — нет причины, 409 — уже подтверждён (после confirm-cancel
      // только админ), 403 — не владелец: показываем сообщение бэкенда.
      setCancelError(err?.message || "Не удалось отменить заказ");
    } finally {
      setCancelling(false);
    }
  };

  const toggleExpand = (id) =>
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const lists = useMemo(() => {
    const safe = Array.isArray(orders) ? orders : [];
    return {
      current: safe.filter((o) => !isTerminalStatus(o.status)),
      history: safe.filter((o) => isTerminalStatus(o.status)),
    };
  }, [orders]);

  /* «Открыть все / Свернуть все» для истории — рядом с заголовком секции. */
  const allHistoryOpen =
    lists.history.length > 0 && expandedIds.size >= lists.history.length;
  const toggleAllHistory = () => {
    setExpandedIds(
      allHistoryOpen ? new Set() : new Set(lists.history.map((o) => o.id)),
    );
  };

  /* Загрузка: заказы ещё null (F2 — не путать с «заказов нет»). */
  if (orders == null && !ordersError) {
    return (
      <div className={styles.ordersTab} aria-busy="true">
        <div className={styles.ordersSkeleton}>
          <div className={`${styles.skeleton} ${styles.skeletonOrderCard}`} />
          <div className={`${styles.skeleton} ${styles.skeletonOrderCard}`} />
          <div className={`${styles.skeleton} ${styles.skeletonOrderCard}`} />
        </div>
      </div>
    );
  }

  /* Ошибка загрузки: честная плашка с повтором, а не «пусто». */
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
            onClick={() => reloadOrders()}
          >
            <Retry size={15} />
            Повторить
          </button>
        </div>
      </div>
    );
  }

  if (!orders || orders.length === 0) {
    return (
      <div className={styles.ordersTab}>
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
      </div>
    );
  }

  const cancelDialogOrder = () => {
    const safe = Array.isArray(orders) ? orders : [];
    return safe.find((o) => o.id === cancelDialogId) || null;
  };

  const renderCancelDialog = (order) => (
    <ConfirmDialog
      isOpen={cancelDialogId === order.id}
      title="Отменить заказ?"
      message={
        <>
          <p className={styles.cancelDialogText}>
            Баллы ({formatPoints(order.totalPoints)}{" "}
            {pluralizePoints(order.totalPoints)}) вернутся на баланс, позиции —
            в магазин. После подтверждения заказ отменяет только администратор
            клуба.
          </p>
          <label
            className={styles.cancelReasonLabel}
            htmlFor={`cancel-reason-${order.id}`}
          >
            Причина отмены
          </label>
          <input
            id={`cancel-reason-${order.id}`}
            className={styles.cancelReasonInput}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Например: ошибся с размером"
            maxLength={500}
            autoComplete="off"
          />
          {cancelError && (
            <p className={styles.cancelErrorText} role="alert">
              {cancelError}
            </p>
          )}
        </>
      }
      confirmText={cancelling ? "Отменяем…" : "Отменить заказ"}
      cancelText="Не отменять"
      destructive
      isLoading={cancelling}
      onConfirm={submitCancel}
      onCancel={closeCancelDialog}
    />
  );

  const renderReceipt = (order) => {
    const cover = imageUrl(order.coverImage) || cap;
    const extra = Math.max(Number(order.itemsCount) - 1, 0);
    const currentStepIdx = milestoneIndex(order.status);
    const cancelled = isCancelledStatus(order.status);
    const cancellable = canCancelOrder(order.status);
    const pickupAddress = order.pickupAddress || FALLBACK_PICKUP_ADDRESS;
    /* Код получения: API отдаёт его только в ready (вопрос 2 аудита). */
    const showPickupCode = order.status === "ready" && order.pickupCode;

    return (
      <article
        key={order.id}
        className={styles.receipt}
        aria-label={`Заказ ${orderNumber(order)}`}
      >
        <header className={styles.receiptHeader}>
          <span className={styles.receiptNumber}>
            <span className={styles.receiptNumberHash}>№</span>
            {orderNumber(order)}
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
              {order.date}
              {order.time ? `, ${order.time}` : ""}
            </span>
            <span className={styles.receiptMetaItem}>
              {order.itemsCount} {positionsWord(order.itemsCount)}
            </span>
          </div>

          {cancelled ? (
            <div className={styles.cancelledBlock}>
              {statusLabel(order)}
              {order.totalPoints > 0 &&
                ` — ${formatPoints(order.totalPoints)} ${pluralizePoints(
                  order.totalPoints,
                )} вернулись на баланс`}
            </div>
          ) : (
            <>
              <ol
                className={styles.statusStepper}
                aria-label={`Статус заказа: ${statusLabel(order)}`}
              >
                {ORDER_MILESTONES.map((step, idx) => {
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

              {showPickupCode && (
                <div className={styles.pickupCode}>
                  <span>
                    <span className={styles.pickupCodeLabel}>
                      Код получения
                    </span>
                    <br />
                    <span className={styles.pickupCodeDigits}>
                      {order.pickupCode}
                    </span>
                    <span className={styles.pickupCodeHint}>
                      назовите его на выдаче
                    </span>
                  </span>
                </div>
              )}

              <div className={styles.pickupPoint}>
                <span>
                  <span className={styles.pickupPointLabel}>Точка выдачи</span>
                  <br />
                  <span className={styles.pickupPointAddress}>
                    {pickupAddress}
                  </span>
                </span>
              </div>
            </>
          )}

          {order.cancelReason && (
            <p className={styles.cancelReasonNote}>
              Причина: {order.cancelReason}
            </p>
          )}

          <div className={styles.receiptActions}>
            <Link
              to={`/profile/orders/${order.id}`}
              className={styles.panelLink}
            >
              Открыть заказ
              <ArrowRight size={13} />
            </Link>
            {cancellable && (
              <button
                type="button"
                className={styles.cancelBtn}
                onClick={() => openCancelDialog(order)}
              >
                Отменить
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  const renderHistoryRow = (order) => {
    const cover = imageUrl(order.coverImage) || cap;
    const extra = Math.max(Number(order.itemsCount) - 1, 0);
    const isOpen = expandedIds.has(order.id);
    const cancelled = isCancelledStatus(order.status);
    const tone = statusTone(order.status);

    let statusClass = styles.historyRowStatusClosed;
    if (tone === "accent") statusClass = styles.historyRowStatusReady;
    else if (tone === "danger") statusClass = styles.historyRowStatusCancelled;
    else if (tone === "steel") statusClass = styles.historyRowStatusWaiting;

    /* Отменённые — возврат («+»), завершённые — расход («−»). */
    const amountSign = cancelled ? "+" : "−";
    const amountClass = cancelled
      ? styles.historyRowAmountRefund
      : styles.historyRowAmountNegative;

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
              Заказ {orderNumber(order)}
              {extra > 0 && ` · ${order.coverName || "товар"} +${extra}`}
            </span>
            <span className={styles.historyRowDate}>
              {order.date}
              {order.time ? ` · ${order.time}` : ""}
            </span>
          </div>
          <span className={`${styles.historyRowStatus} ${statusClass}`}>
            {statusLabel(order)}
          </span>
          <span className={`${styles.historyRowAmount} ${amountClass}`}>
            {amountSign}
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
        <div
          id={`history-detail-${order.id}`}
          className={styles.historyDetail}
          data-open={isOpen ? "true" : "false"}
        >
          <div className={styles.historyDetailClip}>
            <div className={styles.historyDetailInner}>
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
                  {statusLabel(order)}
                </span>
              </div>
              <div className={styles.historyDetailCell}>
                <span className={styles.historyDetailLabel}>Сумма</span>
                <span className={styles.historyDetailValue}>
                  {amountSign}
                  {formatPoints(order.totalPoints)}{" "}
                  {pluralizePoints(order.totalPoints)}
                </span>
              </div>
              {order.cancelReason && (
                <div
                  className={styles.historyDetailCell}
                  style={{ gridColumn: "1 / -1" }}
                >
                  <span className={styles.historyDetailLabel}>
                    Причина отмены
                  </span>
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
          </div>
        </div>
      </React.Fragment>
    );
  };

  const dialogOrder = cancelDialogOrder();

  return (
    <div className={styles.ordersTab} ref={entranceRef}>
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
          {lists.history.length > 1 && (
            <button
              type="button"
              className={styles.historyToggleAll}
              onClick={toggleAllHistory}
              aria-expanded={allHistoryOpen}
            >
              {allHistoryOpen ? "Свернуть все" : "Открыть все"}
            </button>
          )}
        </div>
        {lists.history.length === 0 ? (
          <p className={styles.ordersHint}>
            Полученные и отменённые заказы появятся здесь компактным списком —
            строка раскроется в полную карточку.
          </p>
        ) : (
          <div className={styles.historyList}>
            {lists.history.map(renderHistoryRow)}
          </div>
        )}
      </section>

      {/* Диалог один на вкладку: рендерим для выбранного заказа, чтобы
          фокус-трап и Esc жили в единственном экземпляре. */}
      {dialogOrder && renderCancelDialog(dialogOrder)}
    </div>
  );
};

export default OrdersTab;
