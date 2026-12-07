import { Inject, Injectable } from "@nestjs/common";
import {
  SHOP_ITEMS_REPOSITORY,
  USERS_REPOSITORY,
  type ShopItemsRepositoryPort,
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
import { UserAggregate } from "../../../domain/user/user.aggregate";
import type { OrderRow } from "../../ports/repositories/orders.repository.port";
import { OrderStatusChanged } from "../../../domain/order/events/order-status-changed.event";

/** Платиновый лев: скидка 10% на услуги ФОЦ (B-021, ТЗ FA.02.01). */
export const FOC_SERVICES_CATEGORY = "foc_services";
export const PLATINUM_LEVEL_CODE = "platinum";
export const FOC_DISCOUNT_PERCENT = 10;

/**
 * CreateOrderUseCase — «оформить заказ» (B-020, B-021, B-027).
 *
 * Изменения против старого ShopService.createOrder:
 *   - заказ создаётся в статусе pending (B-020: раньше — сразу completed);
 *   - декремент stock в транзакции (B-021), при нехватке — ошибка;
 *   - скидка 10% на foc_services для «Платинового льва» (B-021/FA.02.01);
 *   - списание баллов — ТОЛЬКО через UserAggregate.spendPoints (B-026);
 *   - сумма считается ТОЛЬКО на сервере (снапшоты по актуальным ценам).
 */
@Injectable()
export class CreateOrderUseCase {
  constructor(
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepositoryPort,
    @Inject(SHOP_ITEMS_REPOSITORY)
    private readonly shopItems: ShopItemsRepositoryPort,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWorkPort,
    @Inject(EVENT_BUS_PORT) private readonly bus: IEventBusPort,
  ) {}

  async execute(
    userId: string,
    items: Array<{ productId: number; quantity: number }>,
  ): Promise<OrderRow> {
    // 1. Склеиваем дубликаты.
    const merged = new Map<number, number>();
    for (const item of items) {
      merged.set(
        item.productId,
        (merged.get(item.productId) ?? 0) + item.quantity,
      );
    }
    if (merged.size === 0) {
      throw new ValidationDomainError("Заказ пуст");
    }

    // 2. Снапшоты по актуальным ценам каталога.
    const user = await this.users.findByIdWithLevel(userId);
    if (!user) {
      throw new NotFoundDomainError("Пользователь не найден");
    }
    const isPlatinum = user.levelCode === PLATINUM_LEVEL_CODE;

    const snapshots: Array<{
      productId: number | null;
      name: string;
      image: string;
      points: number;
      quantity: number;
      linePoints: number;
    }> = [];
    let totalPoints = 0;

    for (const [productId, quantity] of merged) {
      const product = await this.shopItems.findById(productId);
      if (!product) {
        throw new NotFoundDomainError(`Товар #${productId} не найден`);
      }
      // B-021: скидка 10% на услуги ФОЦ для Платинового льва (FA.02.01).
      let unitPoints = product.points;
      if (isPlatinum && product.categoryName === FOC_SERVICES_CATEGORY) {
        unitPoints = Math.max(
          0,
          Math.round(unitPoints * (1 - FOC_DISCOUNT_PERCENT / 100)),
        );
      }
      const linePoints = unitPoints * quantity;
      totalPoints += linePoints;
      snapshots.push({
        productId: product.id,
        name: product.name,
        image: product.image ?? "",
        points: unitPoints,
        quantity,
        linePoints,
      });
    }

    // 3. Транзакция: заказ (pending) + декремент stock + списание баллов.
    const order = await this.uow.run(async (repos) => {
      const snapshot = await repos.users.findById(userId);
      if (!snapshot) {
        throw new NotFoundDomainError("Пользователь не найден");
      }
      const aggregate = new UserAggregate(snapshot);
      // Инвариант «не уйти в минус» — в агрегате (B-026).
      const history = aggregate.spendPoints(
        totalPoints,
        `Покупка: ${snapshots.map((s) => s.name).join(", ")}`,
      );

      // B-021: декремент остатков (нехватка → доменная ошибка, откат tx).
      await repos.shopItems.decrementStock(
        snapshots.map((s) => ({
          productId: s.productId as number,
          quantity: s.quantity,
        })),
      );

      // B-020: заказ рождается в pending, НЕ в completed.
      const created = await repos.orders.createOrder({
        userId,
        totalPoints,
        status: "pending",
        items: snapshots,
      });

      await repos.users.applyPointsChange(aggregate.id, {
        totalPoints: aggregate.totalPoints,
        lifetimePoints: aggregate.lifetimePoints,
      });
      await repos.pointsHistory.create({ userId: userId, ...history });

      return created;
    });

    // B-024: событие для уведомления (заказ создан → pending).
    await this.bus.publish(
      new OrderStatusChanged(order.id, userId, "cart", "pending"),
    );

    return order;
  }
}
