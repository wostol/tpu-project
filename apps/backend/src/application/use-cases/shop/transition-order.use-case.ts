import { Inject, Injectable } from "@nestjs/common";
import {
  ORDERS_REPOSITORY,
  USERS_REPOSITORY,
  type OrdersRepositoryPort,
  type UsersRepositoryPort,
} from "../../ports/repository-tokens";
import {
  UNIT_OF_WORK,
  type UnitOfWorkPort,
} from "../../ports/unit-of-work.port";
import { EVENT_BUS_PORT, type IEventBusPort } from "../../ports/event-bus.port";
import {
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../domain/shared/domain-error";
import {
  OrderAggregate,
  type OrderStatus,
} from "../../../domain/order/order.aggregate";
import { OrderStatusChanged } from "../../../domain/order/events/order-status-changed.event";
import { UserAggregate } from "../../../domain/user/user.aggregate";

/** Метаданные перехода (Э5): кем и почему. */
export interface TransitionMeta {
  /** Кто переводит (UUID админа/пользователя; null — планировщик). */
  changedById?: string | null;
  /** D8/D20: причина — ОБЯЗАТЕЛЬНА для cancelled и refunded. */
  reason?: string;
}

/**
 * TransitionOrderUseCase — перевод заказа по state machine (B-020, B-027)
 * ПОСЛЕ Э5 (решение К4, §3.6).
 *
 *   confirm-payment → processing · mark-ready → ready · pickup → picked_up
 *   complete → completed · cancel → cancelled (возврат баллов, D8)
 *   refund → refunded (админ-возврат, D20)
 *
 * Изменения против прежней версии (новая БД):
 *   - перевод пишет СТРОКУ ТАЙМЛАЙНА OrderStatusHistory (from/to/кем/
 *     причина) — репозиторий делает это вместе с обновлением статуса;
 *     даты фактов у заказа — только из истории (аналитика §8);
 *   - причина отмены/возврата ОБЯЗАТЕЛЬНА (инвариант Э5) — пишется в
 *     Order.cancelReason;
 *   - возврат баллов — через UserAggregate (entryType='refund', Э1),
 *     запись журнала связана relatedOrderId с заказом;
 *   - восстановление остатков — ПО ВАРИАНТАМ (D16): каждый OrderItem
 *     несёт variantId.
 *
 * Валидация перехода — OrderAggregate.transitionTo (B-026): переходы вне
 * матрицы бросают InvalidTransitionDomainError → HTTP 409.
 */
@Injectable()
export class TransitionOrderUseCase {
  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepositoryPort,
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepositoryPort,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWorkPort,
    @Inject(EVENT_BUS_PORT) private readonly bus: IEventBusPort,
  ) {}

  async execute(
    orderId: number,
    toStatus: OrderStatus,
    meta?: TransitionMeta,
  ): Promise<{ orderId: number; status: string }> {
    const order = await this.orders.findById(orderId);
    if (!order) {
      throw new NotFoundDomainError(`Заказ #${orderId} не найден`);
    }

    // D8/D20: причина отмены/возврата обязательна (инвариант Э5).
    const needsReason = toStatus === "cancelled" || toStatus === "refunded";
    if (needsReason && !meta?.reason?.trim()) {
      throw new ValidationDomainError("Укажите причину отмены/возврата заказа");
    }

    const aggregate = new OrderAggregate({
      id: order.id,
      userId: order.userId,
      totalPoints: order.totalPoints,
      status: order.status as OrderStatus,
    });
    const fromStatus = aggregate.status;

    const refund =
      (toStatus === "cancelled" && aggregate.isRefundableOnCancel()) ||
      (toStatus === "refunded" && aggregate.isRefundableOnRefund());

    aggregate.transitionTo(toStatus);

    await this.uow.run(async (repos) => {
      // Э5: статус + таймлайн + cancelReason — одной записью репозитория.
      await repos.orders.updateStatus(orderId, toStatus, {
        changedById: meta?.changedById ?? null,
        reason: meta?.reason ?? null,
      });

      if (refund) {
        // Возврат баллов — только через агрегат (B-026), Э1: refund.
        const snapshot = await repos.users.findById(order.userId);
        if (!snapshot) {
          throw new NotFoundDomainError("Владелец заказа не найден");
        }
        const user = new UserAggregate(snapshot);
        const history = user.refundPoints(
          order.totalPoints,
          `Возврат баллов: отмена/возврат заказа ${order.number ?? `#${orderId}`}`,
        );
        await repos.users.applyPointsChange(user.id, {
          totalPoints: user.totalPoints,
          lifetimePoints: user.lifetimePoints,
        });
        await repos.pointsHistory.create({
          userId: user.id,
          ...history,
          relatedOrderId: order.id,
        });

        // Э3 (D16): восстановление остатков по вариантам.
        await repos.shopItems.restoreVariantStock(
          order.items
            .filter((i) => i.variantId != null)
            .map((i) => ({
              variantId: i.variantId as number,
              quantity: i.quantity,
            })),
        );
      }
    });

    // B-024: уведомление владельца о смене статуса (FA.02.02).
    await this.bus.publish(
      new OrderStatusChanged(orderId, order.userId, fromStatus, toStatus),
    );

    return { orderId, status: toStatus };
  }
}
