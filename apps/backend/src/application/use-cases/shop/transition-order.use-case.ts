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
import { NotFoundDomainError } from "../../../domain/shared/domain-error";
import {
  OrderAggregate,
  type OrderStatus,
} from "../../../domain/order/order.aggregate";
import { OrderStatusChanged } from "../../../domain/order/events/order-status-changed.event";
import { UserAggregate } from "../../../domain/user/user.aggregate";

/**
 * TransitionOrderUseCase — перевод заказа по state machine (B-020, B-027).
 *
 * Эндпоинты модуля orders вызывают этот use case:
 *   confirm-payment → processing · mark-ready → ready · pickup → picked_up
 *   complete → completed · cancel → cancelled (возврат баллов)
 *   refund → refunded (возврат баллов)
 *
 * Валидация перехода — OrderAggregate.transitionTo (B-026): переходы вне
 * матрицы бросают InvalidTransitionDomainError → HTTP 409.
 *
 * Отмена из pending и refund возвращают баллы через UserAggregate и
 * восстанавливают остатки товара (B-021).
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
  ): Promise<{ orderId: number; status: string }> {
    const order = await this.orders.findById(orderId);
    if (!order) {
      throw new NotFoundDomainError(`Заказ #${orderId} не найден`);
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
      await repos.orders.updateStatus(orderId, toStatus);

      if (refund) {
        // Возврат баллов — только через агрегат (B-026).
        const snapshot = await repos.users.findById(order.userId);
        if (!snapshot) {
          throw new NotFoundDomainError("Владелец заказа не найден");
        }
        const user = new UserAggregate(snapshot);
        const history = user.refundPoints(
          order.totalPoints,
          `Возврат баллов: отмена/возврат заказа #${orderId}`,
        );
        await repos.users.applyPointsChange(user.id, {
          totalPoints: user.totalPoints,
          lifetimePoints: user.lifetimePoints,
        });
        await repos.pointsHistory.create({ userId: user.id, ...history });

        // B-021: восстановление остатков.
        await repos.shopItems.restoreStock(
          order.items
            .filter((i) => i.productId != null)
            .map((i) => ({
              productId: i.productId as number,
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
