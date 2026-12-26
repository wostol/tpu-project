import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { apiRequest } from "../auth/apiClient";
import { imageUrl } from "../config";
import { OrderDetailSkeleton } from "../components/ui/Skeleton";
import ConfirmDialog from "../components/ui/ConfirmDialog";
// PageHead — открытая заголовочная полоса (контракт DESIGN v4): страница
// заказа получает тот же каркас «где я», что и остальные страницы.
import PageHead from "../components/layout/PageHead";
import cap from "../image/cap.png";
import styles from "./OrderDetailPage.module.css";
import { ArrowLeft, Retry } from "../Profile/tabs/icons";
// Степпер статуса — один компонент с вкладкой «Заказы» (OrderStepper):
// раньше страница держала собственную копию CSS с расползшейся геометрией
// и хардкод-цветами, плюс дубль-блок «История заказа» повторял те же вехи.
import OrderStepper from "../Profile/tabs/OrderStepper";
import {
  statusLabel,
  statusTone,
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

/* Точная отметка перехода: таймлайн отдаёт ISO, показываем «24.12.2026, 14:35»
 * (как раньше в «Истории заказа» — теперь дата живёт прямо в степпере). */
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
 * OrderDetailPage — страница одного заказа (новая БД, 5 статусов).
 *
 * Ревизия против дубля статуса: раньше «полоса состояния» показывалась
 * ДВАЖДЫ — степпер вех сверху и «История заказа» снизу, разница была
 * только в точных датах переходов. Теперь один степпер (OrderStepper,
 * общий с вкладкой «Заказы») несёт даты вех из GET /orders/:id/timeline:
 * дублирующая секция удалена, у каждой вехи — своя отметка времени.
 *
 * Отдельно: страница переведена с хардкод-цветов (#003466, #ffffff…),
 * на которых не работала тёмная тема, на семантические токены tokens.css.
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
    const cleanupOrder = loadOrder();
    const cleanupTimeline = loadTimeline();
    return () => {
      cleanupOrder?.();
      cleanupTimeline?.();
    };
  }, [loadOrder, loadTimeline]);

  /* Карта «веха → точное время» из таймлайна: последняя отметка статуса
   * выигрывает (статус мог повторяться), первая запись каждой вехи —
   * факт перехода. Отдаём степперу: даты вех живут в степпере. */
  const stepTimes = useMemo(() => {
    if (!Array.isArray(timeline) || timeline.length === 0) return null;
    const map = {};
    for (const row of timeline) {
      if (row.toStatus && !map[row.toStatus]) {
        map[row.toStatus] = formatTimelineDate(row.createdAt);
      }
    }
    return Object.keys(map).length > 0 ? map : null;
  }, [timeline]);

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
          <ArrowLeft size={16} />К списку заказов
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
        <ArrowLeft size={16} />К списку заказов
      </button>

      {/* Полоса «где я» (PageHead, DESIGN v4): без счётчиков и кнопок;
          объект страницы — статус-бейдж справа. Табы/тулбаров тут нет. */}
      <PageHead
        eyebrow="Личный кабинет · Заказы"
        title={`Заказ ${orderNumber(order)}`}
        meta={
          <p className={styles.metaLine}>
            Оформлен {order.date}
            {order.time ? ` · ${order.time}` : ""}
          </p>
        }
        aside={<span className={statusBadgeClass}>{statusLabel(order)}</span>}
        id="order-detail-title"
      />

      {cancelled ? (
        <section className={styles.cancelBlock} aria-label="Заказ отменён">
          <span className={styles.cancelTitle}>Заказ отменён</span>
          {stepTimes?.cancelled && (
            <p className={styles.cancelMeta}>Отменён {stepTimes.cancelled}</p>
          )}
          {order.totalPoints > 0 && (
            <p className={styles.cancelText}>
              {order.totalPoints} {pluralizePoints(order.totalPoints)} вернулись
              на баланс.
            </p>
          )}
          {order.cancelReason && (
            <p className={styles.cancelText}>Причина: {order.cancelReason}</p>
          )}
        </section>
      ) : (
        <section className={styles.statusBlock} aria-label="Статус заказа">
          <OrderStepper order={order} stepTimes={stepTimes} />
          {/* Даты вех — единственный потребитель таймлайна; сбой сети
              не прячет статус, показываем честную строку с ретраем. */}
          {timelineError && (
            <p className={styles.timesError}>
              Не удалось загрузить отметки времени
              <button
                type="button"
                className={styles.timesRetry}
                onClick={() => loadTimeline()}
              >
                <Retry size={14} />
                Повторить
              </button>
            </p>
          )}
        </section>
      )}

      {showPickupCode && (
        <section className={styles.codeBlock} aria-label="Код получения">
          <span className={styles.codeKicker}>Код получения</span>
          <div className={styles.codeRow}>
            <span className={styles.codeValue}>{order.pickupCode}</span>
            <button
              type="button"
              className={styles.codeCopy}
              onClick={copyPickupCode}
              aria-label="Скопировать код получения"
            >
              {codeCopied ? "Скопировано" : "Скопировать"}
            </button>
          </div>
          <p className={styles.codeHint} aria-live="polite">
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

      <section className={styles.items} aria-label="Позиции заказа">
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

      {cancellable && (
        <button
          type="button"
          className={styles.cancelOrderBtn}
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
