import { InvalidTransitionDomainError } from "../shared/domain-error";

/**
 * OrderAggregate — агрегат «Заказ» (B-020, B-026).
 *
 * Жизненный цикл заказа (ТЗ + дорожная карта, диаграмма 3):
 *   pending → processing → preparing → ready → picked_up → completed
 *   pending → cancelled (возврат баллов)
 *   completed → refunded (возврат баллов админом)
 *
 * Переходы вне матрицы ЗАПРЕЩЕНЫ: transitionTo('completed') из 'pending'
 * бросает InvalidTransitionDomainError → HTTP 409. Это закрывает баг,
 * когда заказ создавался сразу со status="completed".
 */

export const ALLOWED_TRANSITIONS: Readonly<Record<string, readonly string[]>> =
  {
    pending: ["processing", "cancelled"],
    processing: ["preparing"],
    preparing: ["ready"],
    ready: ["picked_up"],
    picked_up: ["completed"],
    completed: ["refunded"],
    cancelled: [],
    refunded: [],
  };

export const ORDER_STATUSES = [
  "pending",
  "processing",
  "preparing",
  "ready",
  "picked_up",
  "completed",
  "cancelled",
  "refunded",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface OrderSnapshot {
  id: number;
  userId: string;
  totalPoints: number;
  status: OrderStatus;
}

export class OrderAggregate {
  constructor(private readonly state: OrderSnapshot) {}

  get id(): number {
    return this.state.id;
  }

  get userId(): string {
    return this.state.userId;
  }

  get totalPoints(): number {
    return this.state.totalPoints;
  }

  get status(): OrderStatus {
    return this.state.status;
  }

  /**
   * Валидирует и применяет переход state machine (B-020).
   * Бросает InvalidTransitionDomainError на запрещённый переход.
   */
  transitionTo(newStatus: OrderStatus): OrderStatus {
    const allowed = ALLOWED_TRANSITIONS[this.state.status] ?? [];
    if (!allowed.includes(newStatus)) {
      throw new InvalidTransitionDomainError(
        `Переход «${this.state.status}» → «${newStatus}» запрещён. ` +
          `Допустимы: ${allowed.length ? allowed.join(", ") : "нет (терминальный статус)"}`,
      );
    }
    this.state.status = newStatus;
    return newStatus;
  }

  /**
   * B-020: отмена возвращает баллы — только из статуса pending.
   */
  isRefundableOnCancel(): boolean {
    return this.state.status === "pending";
  }

  /**
   * B-020: refund возможен после выдачи/завершения.
   */
  isRefundableOnRefund(): boolean {
    return (
      this.state.status === "completed" || this.state.status === "picked_up"
    );
  }
}
