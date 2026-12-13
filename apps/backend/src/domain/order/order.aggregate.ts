import { InvalidTransitionDomainError } from "../shared/domain-error";

/**
 * OrderAggregate — агрегат «Заказ» (B-020, B-026).
 *
 * Жизненный цикл заказа — Э5 (решение К4, 8 канонических кодов):
 *   pending → processing → preparing → ready → picked_up → completed
 *   pending → cancelled (отмена ПОЛЬЗОВАТЕЛЕМ, возврат баллов — D8)
 *   processing/preparing/ready → refunded (админ-отмена с возвратом — D20)
 *   completed — терминальный (история выдачи не переписывается)
 *
 * Переходы вне матрицы ЗАПРЕЩЕНЫ: transitionTo('completed') из 'pending'
 * бросает InvalidTransitionDomainError → HTTP 409. Это закрывает баг,
 * когда заказ создавался сразу со status="completed".
 */

export const ALLOWED_TRANSITIONS: Readonly<Record<string, readonly string[]>> =
  {
    pending: ["processing", "cancelled"],
    processing: ["preparing", "refunded"],
    preparing: ["ready", "refunded"],
    ready: ["picked_up", "refunded"],
    picked_up: ["completed"],
    completed: [],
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
   * B-020 + D8: отмена пользователем — только из pending, баллы
   * возвращаются, остатки вариантов восстанавливаются.
   */
  isRefundableOnCancel(): boolean {
    return this.state.status === "pending";
  }

  /**
   * B-020 + D20: админ-возврат — из обработки/подготовки/готовности
   * (completed терминален: выданный заказ — факт истории).
   */
  isRefundableOnRefund(): boolean {
    return (
      this.state.status === "processing" ||
      this.state.status === "preparing" ||
      this.state.status === "ready"
    );
  }
}
