import { InvalidTransitionDomainError } from "../shared/domain-error";

/**
 * OrderAggregate — агрегат «Заказ» (B-020, B-026).
 *
 * Жизненный цикл заказа — 5 статусов (ответ владельца на вопрос 5 аудита;
 * выдача «из рук в руки», без логистики):
 *
 *   pending → preparing → ready → completed
 *   pending | preparing | ready → cancelled (возврат баллов)
 *   completed / cancelled — терминальные.
 *
 * Убраны processing / picked_up / refunded: при личной передаче они не несут
 * отдельного пользовательского смысла. Студент в любом случае видит «Отменён»;
 * КТО отменил и почему — в OrderStatusHistory.changedById/reason (Э5) и AuditLog.
 *
 * Переходы вне матрицы ЗАПРЕЩЕНЫ: transitionTo('completed') из 'pending'
 * бросает InvalidTransitionDomainError → HTTP 409. Это закрывает баг,
 * когда заказ создавался сразу со status="completed".
 */

export const ALLOWED_TRANSITIONS: Readonly<Record<string, readonly string[]>> =
  {
    pending: ["preparing", "cancelled"],
    preparing: ["ready", "cancelled"],
    ready: ["completed", "cancelled"],
    completed: [],
    cancelled: [],
  };

export const ORDER_STATUSES = [
  "pending",
  "preparing",
  "ready",
  "completed",
  "cancelled",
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
   * B-020 + D8 + Q5(аудит): отмена с возвратом баллов — из любого
   * нетерминального статуса. Баллы уже списаны при checkout (D7), поэтому
   * ЛЮБАЯ отмена их возвращает. Различие «кто отменил» живёт в истории
   * (changedById/reason), а не в статусе.
   */
  isRefundableOnCancel(): boolean {
    return (
      this.state.status === "pending" ||
      this.state.status === "preparing" ||
      this.state.status === "ready"
    );
  }
}
