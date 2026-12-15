import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { apiRequest } from "../auth/apiClient";
import { imageUrl } from "../config";
import { OrderDetailSkeleton } from "../components/ui/Skeleton";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import cap from "../image/cap.png";
import styles from "./OrderDetailPage.module.css";
import { pluralizePoints } from "../lib/plural";
import { formatDateRu } from "../lib/format";
import { canCancelOrder, orderStatusMeta } from "../lib/statuses";
import { Retry } from "../Profile/tabs/icons";

/*
 * Страница заказа — квитанция + таймлайн статусов (UX-спека, раздел 4).
 *
 * Даты фактов — ТОЛЬКО из OrderStatusHistory (GET /orders/:id/timeline,
 * Э5 §3.6): «кем, когда и почему переведён статус». Раньше страница
 * показывала только createdAt — половина истории заказа терялась.
 *
 * Отмена — из pending (D8: возврат баллов, причина обязательна),
 * подтверждение диалогом; статусы — из единого словаря lib/statuses.
 */
const OrderDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [timeline, setTimeline] = useState(null);
  const [timelineError, setTimelineError] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    setOrder(null);
    setTimeline(null);
    setLoading(true);
    apiRequest(`/profile/orders/${id}`)
      .then((data) => !cancelled && setOrder(data))
      .catch(
        (e) =>
          !cancelled && setError(e.message || "Не удалось загрузить заказ"),
      )
      .finally(() => !cancelled && setLoading(false));

    apiRequest(`/orders/${id}/timeline`)
      .then((data) => {
        if (cancelled) return;
        setTimeline(Array.isArray(data) ? data : []);
        setTimelineError(null);
      })
      .catch((e) => {
        if (cancelled) return;
        setTimeline([]);
        setTimelineError(e?.message || "Не удалось загрузить историю");
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const reloadOrder = async () => {
    try {
      const [next, nextTimeline] = await Promise.all([
        apiRequest(`/profile/orders/${id}`),
        apiRequest(`/orders/${id}/timeline`),
      ]);
      setOrder(next);
      setTimeline(Array.isArray(nextTimeline) ? nextTimeline : []);
      setTimelineError(null);
    } catch (e) {
      setError(e?.message || "Не удалось обновить заказ");
    }
  };

  const confirmCancel = async () => {
    if (cancelBusy) return;
    setCancelBusy(true);
    setCancelError(null);
    try {
      await apiRequest(`/orders/${id}/transition`, {
        method: "POST",
        body: JSON.stringify({
          status: "cancelled",
          reason: cancelReason.trim() || "Отменено пользователем",
        }),
      });
      setCancelDialogOpen(false);
      await reloadOrder();
    } catch (e) {
      setCancelError(e?.message || "Не удалось отменить заказ");
    } finally {
      setCancelBusy(false);
    }
  };

  if (loading) return <OrderDetailSkeleton />;
  if (error)
    return (
      <div className={styles.detail}>
        <button
          type="button"
          onClick={() => navigate("/profile?tab=orders")}
          className={styles.back}
        >
          ← К списку заказов
        </button>
        <div className={styles.errorBlock} role="alert">
          <p className={styles.errorText}>{error}</p>
          <button
            type="button"
            className={styles.errorRetry}
            onClick={reloadOrder}
          >
            <Retry size={13} /> Повторить
          </button>
        </div>
      </div>
    );
  if (!order) return null;

  const statusMeta = orderStatusMeta(order.status);
  const cancellable = canCancelOrder(order.status);

  return (
    <div className={styles.detail}>
      <button
        type="button"
        onClick={() => navigate("/profile?tab=orders")}
        className={styles.back}
      >
        ← К списку заказов
      </button>

      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>
            Заказ {order.number ? `№ ${order.number}` : `№${order.id}`}
          </h1>
          <p className={styles.meta}>
            {order.date} {order.time ? `• ${order.time}` : ""}
          </p>
        </div>
        <span className={styles.status}>{statusMeta.label}</span>
      </header>

      {order.pickupAddress && (
        <section className={styles.pickupBlock}>
          <span className={styles.pickupTitle}>Точка выдачи</span>
          <p className={styles.pickupAddress}>{order.pickupAddress}</p>
          <p className={styles.pickupHint}>
            Возьмите с собой студенческий билет — заказ выдаётся лично.
          </p>
        </section>
      )}

      <section className={styles.items}>
        {order.items.map((it) => (
          <article key={it.id} className={styles.item}>
            <div className={styles.itemImage}>
              <img
                src={imageUrl(it.image) || cap}
                alt={it.name}
                onError={(e) => {
                  if (e.currentTarget.src !== cap) e.currentTarget.src = cap;
                }}
              />
            </div>
            <div className={styles.itemInfo}>
              <h3 className={styles.itemName}>{it.name}</h3>
              {it.sizeLabel && it.sizeLabel !== "Без размера" && (
                <p className={styles.itemSize}>Размер: {it.sizeLabel}</p>
              )}
              <p className={styles.itemLine}>
                {it.points} {pluralizePoints(it.points)} × {it.quantity} шт.
              </p>
            </div>
            <div className={styles.itemTotal}>
              {it.linePoints} {pluralizePoints(it.linePoints)}
            </div>
          </article>
        ))}
      </section>

      {/* Таймлайн статусов — даты фактов из OrderStatusHistory (Э5 §3.6) */}
      <section className={styles.timelineBlock} aria-label="История статусов">
        <h2 className={styles.timelineTitle}>История статусов</h2>
        {timeline === null ? (
          <p className={styles.timelineHint} aria-busy="true">
            Загружаем историю…
          </p>
        ) : timelineError ? (
          <div className={styles.timelineError}>
            <p className={styles.timelineHint}>{timelineError}</p>
            <button
              type="button"
              className={styles.errorRetry}
              onClick={reloadOrder}
            >
              <Retry size={12} /> Повторить
            </button>
          </div>
        ) : timeline.length === 0 ? (
          <p className={styles.timelineHint}>
            Заказ создан, статусы появятся после первого перевода.
          </p>
        ) : (
          <ol className={styles.timeline}>
            {timeline.map((row) => {
              const to = orderStatusMeta(row.toStatus);
              return (
                <li key={row.id} className={styles.timelineRow}>
                  <span className={styles.timelineDot} aria-hidden="true" />
                  <span className={styles.timelineDate}>
                    {formatDateRu(row.createdAt)}
                    {row.createdAt
                      ? `, ${new Date(row.createdAt).toLocaleTimeString(
                          "ru-RU",
                          {
                            hour: "2-digit",
                            minute: "2-digit",
                          },
                        )}`
                      : ""}
                  </span>
                  <span className={styles.timelineStatus}>{to.label}</span>
                  {row.reason && (
                    <span className={styles.timelineReason}>{row.reason}</span>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <footer className={styles.total}>
        <span>Итого списано</span>
        <span className={styles.totalValue}>
          −{order.totalPoints} {pluralizePoints(order.totalPoints)}
        </span>
      </footer>

      {/* Отмена — только из pending (D8) */}
      {cancellable && (
        <button
          type="button"
          className={styles.cancelBtn}
          onClick={() => {
            setCancelError(null);
            setCancelReason("");
            setCancelDialogOpen(true);
          }}
        >
          Отменить заказ
        </button>
      )}

      <ConfirmDialog
        isOpen={cancelDialogOpen}
        title="Отмена заказа"
        destructive
        message={
          <>
            <p>
              Отменить заказ{" "}
              {order.number ? `№ ${order.number}` : `№${order.id}`}? Баллы (
              {order.totalPoints} {pluralizePoints(order.totalPoints)}) вернутся
              на баланс.
            </p>
            <label
              className={styles.cancelReasonLabel}
              htmlFor="order-detail-cancel-reason"
            >
              Причина (запишется в историю заказа)
            </label>
            <input
              id="order-detail-cancel-reason"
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
        }
        onConfirm={confirmCancel}
        onCancel={() => {
          setCancelDialogOpen(false);
          setCancelError(null);
        }}
        confirmText={cancelBusy ? "Отменяем…" : "Отменить заказ"}
        cancelText="Оставить"
        isLoading={cancelBusy}
      />

      <p className={styles.ordersLink}>
        <Link to="/profile?tab=orders">Все заказы →</Link>
      </p>
    </div>
  );
};

export default OrderDetailPage;
