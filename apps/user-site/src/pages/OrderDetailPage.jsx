import { useCallback, useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { apiRequest } from "../auth/apiClient";
import { imageUrl } from "../config";
import { OrderDetailSkeleton } from "../components/ui/Skeleton";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import cap from "../image/cap.png";
import styles from "./OrderDetailPage.module.css";
import { Check } from "../Profile/tabs/icons";
import {
  statusLabel,
  statusTone,
  ORDER_MILESTONES,
  milestoneIndex,
  isCancelledStatus,
  canCancelOrder,
} from "../lib/orderStatus";

const pluralizePoints = (n) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return "баллов";
  if (m10 === 1) return "балл";
  if (m10 >= 2 && m10 <= 4) return "балла";
  return "баллов";
};

const orderNumber = (order) =>
  order.number || (order.id != null ? `№${order.id}` : "—");

const formatTimelineDate = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${dd}.${mm}.${d.getFullYear()}, ${hh}:${mi}`;
};

/**
OrderDetailPage — страница одного заказа (новая БД, 5 статусов).
Багфикс cleanupOrder is not a function: loadOrder / loadTimeline
больше НЕ async — они возвращают синхронную cleanup-функцию, а
запрос выполняют через .then().catch().finally(). Иначе async
оборачивает return в Promise, и useEffect пытается вызвать Promise
при размонтировании.
*/
const OrderDetailPage = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [timeline, setTimeline] = useState(null);
  const [timelineError, setTimelineError] = useState(null);
  const [timelineLoading, setTimelineLoading] = useState(true);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState(null);
  const [cancelling, setCancelling] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  /* ── Загрузка заказа ──────────────────────────────────────────────
     НЕ async: возвращает cleanup-функцию напрямую. Запрос идёт через
     цепочку промисов; cancelled-флаг предотвращает setState на
     размонтированном компоненте (классический React-паттерн). */
  const loadOrder = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiRequest(`/profile/orders/${id}`)
      .then((data) => {
        if (!cancelled) setOrder(data);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message || "Не удалось загрузить заказ");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  /* ── Загрузка таймлайна: тот же паттерн, независимый ретрай ────── */
  const loadTimeline = useCallback(() => {
    let cancelled = false;
    setTimelineLoading(true);
    setTimelineError(null);
    apiRequest(`/orders/${id}/timeline`)
      .then((data) => {
        if (!cancelled) setTimeline(Array.isArray(data) ? data : []);
      })
      .catch((e) => {
        if (!cancelled)
          setTimelineError(e.message || "Не удалось загрузить историю");
      })
      .finally(() => {
        if (!cancelled) setTimelineLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    /* Теперь cleanupOrder и cleanupTimeline — настоящие функции,
       а не Promise. useEffect корректно вызывает их при cleanup. */
    const cleanupOrder = loadOrder();
    const cleanupTimeline = loadTimeline();
    return () => {
      cleanupOrder?.();
      cleanupTimeline?.();
    };
  }, [loadOrder, loadTimeline]);

  const closeCancelDialog = () => {
    if (cancelling) return;
    setCancelOpen(false);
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
      await apiRequest(`/orders/${id}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      setCancelOpen(false);
      setCancelReason("");
      await Promise.allSettled([loadOrder(), loadTimeline()]);
    } catch (err) {
      setCancelError(err?.message || "Не удалось отменить заказ");
    } finally {
      setCancelling(false);
    }
  };

  const copyPickupCode = async () => {
    if (!order?.pickupCode) return;
    try {
      await navigator.clipboard.writeText(String(order.pickupCode));
      setCodeCopied(true);
      setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      /* clipboard недоступен — молча остаёмся в исходном состоянии */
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
            onClick={() => loadOrder()}
          >
            Повторить
          </button>
        </div>
      </div>
    );
  if (!order) return null;

  const cancelled = isCancelledStatus(order.status);
  const cancellable = canCancelOrder(order.status);
  const currentStepIdx = milestoneIndex(order.status);
  const tone = statusTone(order.status);
  const showPickupCode = order.status === "ready" && order.pickupCode;
  const statusBadgeClass = `${styles.status} ${
    tone === "accent"
      ? styles.statusReady
      : tone === "danger"
        ? styles.statusCancelled
        : tone === "muted"
          ? styles.statusDone
          : styles.statusWaiting
  }`;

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
          <h1 className={styles.title}>Заказ {orderNumber(order)}</h1>
          <p className={styles.meta}>
            {order.date} {order.time ? `• ${order.time}` : ""}
          </p>
        </div>
        <span className={statusBadgeClass}>{statusLabel(order)}</span>
      </header>

      {cancelled ? (
        <section
          className={styles.cancelReasonBlock}
          aria-label="Заказ отменён"
        >
          <span className={styles.cancelReasonTitle}>Заказ отменён</span>
          {order.totalPoints > 0 && (
            <p className={styles.cancelReasonText}>
              {order.totalPoints} {pluralizePoints(order.totalPoints)} вернулись
              на баланс.
            </p>
          )}
          {order.cancelReason && (
            <p className={styles.cancelReasonText}>
              Причина: {order.cancelReason}
            </p>
          )}
        </section>
      ) : (
        <section className={styles.stepperBlock} aria-label="Статус заказа">
          <ol className={styles.stepper}>
            {ORDER_MILESTONES.map((step, idx) => {
              const isDone = idx < currentStepIdx;
              const isCurrent = idx === currentStepIdx;
              const isCurrentReady = isCurrent && order.status === "ready";
              const cls = `${styles.step} ${
                isDone
                  ? styles.stepDone
                  : isCurrent
                    ? isCurrentReady
                      ? `${styles.stepCurrent} ${styles.stepCurrentReady}`
                      : styles.stepCurrent
                    : styles.stepPending
              }`;
              return (
                <li key={step.key} className={cls}>
                  <span className={styles.stepDot} aria-hidden="true">
                    {isDone || isCurrent ? <Check size={10} /> : null}
                  </span>
                  <span className={styles.stepLabel}>{step.label}</span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {showPickupCode && (
        <section className={styles.pickupCodeBlock} aria-label="Код получения">
          <span className={styles.pickupCodeKicker}>Код получения</span>
          <div className={styles.pickupCodeRow}>
            <span className={styles.pickupCodeValue}>{order.pickupCode}</span>
            <button
              type="button"
              className={styles.pickupCodeCopy}
              onClick={copyPickupCode}
            >
              {codeCopied ? "Скопировано" : "Скопировать"}
            </button>
          </div>
          <p className={styles.pickupCodeHint} aria-live="polite">
            Назовите этот код на выдаче — администратор сверит его и завершит
            заказ.
          </p>
        </section>
      )}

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
              <img src={imageUrl(it.image) || cap} alt={it.name} />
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

      <footer className={styles.total}>
        <span>Итого {cancelled ? "возвращено" : "списано"}</span>
        <span className={styles.totalValue}>
          {cancelled ? "+" : "−"}
          {order.totalPoints} {pluralizePoints(order.totalPoints)}
        </span>
      </footer>

      <section
        className={styles.timelineBlock}
        aria-label="История статусов заказа"
      >
        <h2 className={styles.timelineTitle}>История заказа</h2>
        {timelineLoading && (
          <p className={styles.timelineHint}>Загружаем историю…</p>
        )}
        {timelineError && (
          <div className={styles.timelineError} role="alert">
            <p className={styles.timelineHint}>{timelineError}</p>
            <button
              type="button"
              className={styles.errorRetry}
              onClick={() => loadTimeline()}
            >
              Повторить
            </button>
          </div>
        )}
        {timeline && timeline.length > 0 && (
          <ol className={styles.timeline}>
            {timeline.map((row) => (
              <li key={row.id} className={styles.timelineRow}>
                <span
                  className={`${styles.timelineDot} ${
                    row.toStatus === order.status
                      ? styles.timelineDotCurrent
                      : ""
                  }`}
                  aria-hidden="true"
                />
                <span className={styles.timelineDate}>
                  {formatTimelineDate(row.createdAt)}
                </span>
                <span className={styles.timelineStatus}>
                  {statusLabel(row.toStatus)}
                </span>
                {row.reason && (
                  <span className={styles.timelineReason}>
                    Причина: {row.reason}
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
        {timeline && timeline.length === 0 && !timelineError && (
          <p className={styles.timelineHint}>
            Заказ только оформлен — история переходов появится после
            подтверждения.
          </p>
        )}
      </section>

      {cancellable && (
        <button
          type="button"
          className={styles.cancelBtn}
          onClick={() => setCancelOpen(true)}
        >
          Отменить заказ
        </button>
      )}
      <ConfirmDialog
        isOpen={cancelOpen}
        title="Отменить заказ?"
        message={
          <>
            <p className={styles.cancelDialogText}>
              Баллы ({order.totalPoints} {pluralizePoints(order.totalPoints)})
              вернутся на баланс, позиции — в магазин. После подтверждения заказ
              отменяет только администратор клуба.
            </p>
            <label
              className={styles.cancelReasonLabel}
              htmlFor="cancel-reason-detail"
            >
              Причина отмены
            </label>
            <input
              id="cancel-reason-detail"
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
    </div>
  );
};

export default OrderDetailPage;
