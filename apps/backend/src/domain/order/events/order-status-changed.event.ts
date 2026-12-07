import { DomainEvent } from "../../shared/domain-event";

/**
 * OrderStatusChanged — «статус заказа изменился» (B-024).
 *
 * Публикуется TransitionOrderUseCase. NotificationHandler создаёт
 * in-app уведомление для владельца заказа (ТЗ FA.02.02).
 */
export class OrderStatusChanged extends DomainEvent {
  constructor(
    readonly orderId: number,
    readonly userId: string,
    readonly fromStatus: string,
    readonly toStatus: string,
  ) {
    super();
  }
}
