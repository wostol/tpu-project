import React from "react";
import styles from "./OrderStepper.module.css";
import { Check } from "./icons";
import {
  ORDER_MILESTONES,
  milestoneIndex,
  statusLabel,
} from "../../lib/orderStatus";

/**
 * OrderStepper — ЕДИНСТВЕННЫЙ степпер статуса заказа (DESIGN v4 §6.6).
 *
 * Живёт в двух местах и больше нигде не дублируется:
 *   • вкладка «Заказы» (квитанция текущего заказа) — без дат;
 *   • страница заказа /profile/orders/:id — с точными датами переходов.
 *
 * Дубли степпера (в OrdersTab и OrderDetailPage писались двумя копиями
 * CSS с расползшейся геометрией: 16 против 17px, разные хардкод-цвета)
 * устранены одним компонентом: 4 вехи ЖЦ 1:1 со статусами БД
 * (pending → preparing → ready → completed), cancelled — терминальный
 * исход, его степпер не показывает (родитель рендерит плашку причины).
 *
 * Пропсы:
 *   status    — код статуса заказа (строка);
 *   order     — объект заказа (для statusLabel приоритет statusName из API,
 *              C7 аудита); достаточно передать что-то одно: status или order;
 *   stepTimes — карта { pending: "21.12.2026, 18:00", … } из таймлайна
 *              (GET /orders/:id/timeline): точное время перехода вехи.
 *              На вкладке не передаётся — компактный степпер без дат;
 *   className — внешний отступ/ширина от родителя.
 *
 * Токены — только канонические семантические (§12): обе темы и
 * data-contrast="high" флипаются без локальных деградаций.
 */
const OrderStepper = ({ status, order, stepTimes, className }) => {
  const code = status ?? order?.status;
  const currentIdx = milestoneIndex(code);

  /* Отменён/неизвестный статус: степпер не имеет смысла — скрыт. */
  if (currentIdx < 0) return null;

  return (
    <ol
      className={className ? `${styles.stepper} ${className}` : styles.stepper}
      aria-label={`Статус заказа: ${statusLabel(order ?? code)}`}
    >
      {ORDER_MILESTONES.map((step, idx) => {
        const isDone = idx < currentIdx;
        const isCurrent = idx === currentIdx;
        const isReadyNow = isCurrent && code === "ready";
        const cls = [
          styles.step,
          isDone
            ? styles.stepDone
            : isCurrent
              ? styles.stepCurrent
              : styles.stepPending,
          isReadyNow ? styles.stepReady : "",
        ]
          .filter(Boolean)
          .join(" ");

        const time = stepTimes?.[step.key];

        return (
          <li key={step.key} className={cls}>
            <span className={styles.dot} aria-hidden="true">
              {isDone || isCurrent ? <Check size={10} /> : null}
            </span>
            <span className={styles.label}>{step.label}</span>
            {time ? (
              <span className={styles.time}>
                <span className={styles.timeDate}>{time}</span>
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
};

export default OrderStepper;
