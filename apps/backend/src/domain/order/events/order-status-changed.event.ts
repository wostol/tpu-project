import { DomainEvent } from "../../shared/domain-event";

/**
 * OrderStatusChanged — «статус заказа изменился» (B-024).
 *
 * Публикуется TransitionOrderUseCase. NotificationHandler создаёт
 * in-app уведомление для владельца заказа (ТЗ FA.02.02).
 *
 * Вопрос 2 аудита: при переходе в ready событие несёт pickupCode —
 * код получения, который студент называет при выдаче. Он
 * попадает в текст уведомления; письмо (order-ready) грузит код
 * из БД в момент отправки (MailService).
 */
export class OrderStatusChanged extends DomainEvent {
  constructor(
    readonly orderId: number,
    readonly userId: string,
    readonly fromStatus: string,
    readonly toStatus: string,
    /** Код получения заказа (заполняется только при toStatus = 'ready'). */
    readonly pickupCode?: string | null,
  ) {
    super();
  }
}
