import { Inject, Injectable } from "@nestjs/common";
import {
  ORDERS_REPOSITORY,
  SHOP_ITEMS_REPOSITORY,
  USERS_REPOSITORY,
  type OrdersRepositoryPort,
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

/** Позиция корзины ПОСЛЕ Э3: товар × вариант (размер). */
export interface CheckoutItemInput {
  variantId: number;
  quantity: number;
}

/**
 * CreateOrderUseCase — «оформить заказ» (B-020, B-021, B-027) ПОСЛЕ Э3/Э5.
 *
 * Изменения против прежней версии (новая БД):
 *   - корзина = пары (variantId, quantity) — остатки живут на вариантах
 *     (D16); снапшоты имени/картинки/цены берутся по товару варианта,
 *     снапшот подписи размера — sizeLabel переживает удаление варианта;
 *   - точка выдачи ОБЯЗАТЕЛЬНА (D17): заказ несёт pickupPointId +
 *     снапшот pickupAddress (точка может переехать — снапшот держит
 *     историю); номера/таймлайн пишет OrdersRepository (Э5, §3.6):
 *     первая строка OrderStatusHistory (NULL → pending) создаётся
 *     вместе с заказом — даты фактов у заказа только из истории;
 *   - списание баллов — ТОЛЬКО через UserAggregate.spendPoints (B-026),
 *     запись журнала — entryType='purchase' со связью relatedOrderId;
 *   - скидка 10% на foc_services для «Платинового льва» (B-021/FA.02.01);
 *   - сумма считается ТОЛЬКО на сервере (снапшоты по актуальным ценам).
 */
@Injectable()
export class CreateOrderUseCase {
  constructor(
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepositoryPort,
    @Inject(SHOP_ITEMS_REPOSITORY)
    private readonly shopItems: ShopItemsRepositoryPort,
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepositoryPort,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWorkPort,
    @Inject(EVENT_BUS_PORT) private readonly bus: IEventBusPort,
  ) {}

  async execute(
    userId: string,
    items: CheckoutItemInput[],
    pickupPointId: number,
    /** Идемпотентность checkout (аудит корзины §6): ключ от клиента;
     *  двойной клик/повтор запроса не списывает баллы дважды — возвращается
     *  уже созданный заказ. Уникальность держит индекс Order.idempotencyKey. */
    idempotencyKey?: string | null,
  ): Promise<OrderRow> {
    // 0. Идемпотентный повтор: заказ с этим ключом уже существует.
    if (idempotencyKey) {
      const existing =
        await this.orders.findOrderByIdempotencyKey(idempotencyKey);
      if (existing && existing.userId === userId) {
        return existing;
      }
    }

    // 1. Пустая корзина / дубликаты вариантов схлопываем.
    if (items.length === 0) {
      throw new ValidationDomainError("Заказ пуст");
    }
    const merged = new Map<number, number>();
    for (const item of items) {
      merged.set(
        item.variantId,
        (merged.get(item.variantId) ?? 0) + item.quantity,
      );
    }

    // 2. Снапшоты по вариантам (цены товара фиксируются на момент).
    const user = await this.users.findByIdWithLevel(userId);
    if (!user) {
      throw new NotFoundDomainError("Пользователь не найден");
    }
    const isPlatinum = user.levelCode === PLATINUM_LEVEL_CODE;

    const snapshots: Array<{
      productId: number | null;
      variantId: number;
      name: string;
      image: string;
      points: number;
      quantity: number;
      linePoints: number;
      sizeLabel: string;
    }> = [];
    let totalPoints = 0;

    for (const [variantId, quantity] of merged) {
      if (quantity <= 0) {
        throw new ValidationDomainError("Количество должно быть больше нуля");
      }
      // Э3 (D16): вариант + товар для снапшотов (имя/цена/размер).
      const ctx = await this.shopItems.findVariantById(variantId);
      if (!ctx) {
        throw new NotFoundDomainError(`Вариант #${variantId} не найден`);
      }
      const { item: product, variant } = ctx;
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
        variantId,
        name: product.name,
        image: product.image ?? "",
        points: unitPoints,
        quantity,
        linePoints,
        sizeLabel: variant.sizeName,
      });
    }

    // 3. Транзакция (UoW): декремент вариантов + заказ с точкой выдачи,
    //    номером и таймлайном (Э5) + списание баллов через агрегат.
    // Гонка идемпотентности: два одновременных запроса с одним ключом
    // оба прошли проверку (0) — второй падает на UNIQUE-индексе внутри
    // транзакции; отдаём уже созданный заказ, ничего не списывая повторно.
    let order: OrderRow;
    try {
      order = await this.uow.run(async (repos) => {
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

        // Э3 (D16): декремент остатков вариантов (нехватка → откат tx).
        await repos.shopItems.decrementVariantStock(
          snapshots.map((s) => ({
            variantId: s.variantId,
            quantity: s.quantity,
          })),
        );

        // Э5: заказ рождается в pending с точкой выдачи и номером; первая
        // строка таймлайна (NULL → pending) пишется созданием.
        const created = await repos.orders.createOrder({
          userId,
          totalPoints,
          status: "pending",
          pickupPointId,
          idempotencyKey: idempotencyKey ?? null,
          items: snapshots,
        });

        // К1 (аудит, критический дефект): ОТНОСИТЕЛЬНОЕ списание.
        // history.points отрицателен; репозиторий выполняет guarded-декремент
        // (UPDATE ... WHERE totalPoints >= сумма) — два параллельных checkout
        // одного пользователя не списывают баллы дважды.
        await repos.users.applyPointsChange(aggregate.id, {
          totalPointsDelta: history.points,
          lifetimePointsDelta: 0, // уровень не падает от покупок (B-026)
        });
        // Э1 (§3.8): связь журнала с заказом-источником.
        await repos.pointsHistory.create({
          userId,
          ...history,
          relatedOrderId: created.id,
        });

        return created;
      });
    } catch (err) {
      const isDuplicate =
        (err as { code?: string })?.code === "P2002" ||
        String((err as Error)?.message ?? "").includes("idempotencyKey");
      if (isDuplicate && idempotencyKey) {
        const existing =
          await this.orders.findOrderByIdempotencyKey(idempotencyKey);
        if (existing && existing.userId === userId) {
          return existing;
        }
      }
      throw err;
    }

    // B-024: событие для уведомления (заказ создан → pending).
    await this.bus.publish(
      new OrderStatusChanged(order.id, userId, "cart", "pending"),
    );

    return order;
  }
}
