import { Inject, Injectable } from "@nestjs/common";
import { randomInt } from "node:crypto";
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

/** Метаданные перехода (Э5): кем, почему, с каким кодом получения. */
export interface TransitionMeta {
  /** Кто переводит (UUID админа/пользователя; null — система). */
  changedById?: string | null;
  /** Причина — ОБЯЗАТЕЛЬНА для cancelled (инвариант Э5/D8). */
  reason?: string;
  /**
   * Вопрос 2 аудита: код получения заказа. При переходе в ready ГЕНЕРИРУЕТСЯ
   * здесь и уходит студенту с уведомлением и письмом «готов к выдаче»; при
   * переходе в completed СВЕРЯЕТСЯ с сохранённым кодом заказа (админ вводит
   * код студента в момент передачи «из рук в руки»).
   */
  pickupCode?: string | null;
}

/** Код получения — 6 цифр (0…999999, слева добиваем нулями). */
const PICKUP_CODE_BOUND = 1_000_000;

function generatePickupCode(): string {
  // node:crypto — криптостойкий равномерный выбор; никакого Math.random.
  return String(randomInt(0, PICKUP_CODE_BOUND)).padStart(6, "0");
}

/**
 * TransitionOrderUseCase — перевод заказа по state machine (B-020, B-027).
 *
 * ЖЦ — 5 статусов (ответ владельца на вопрос 5 аудита, выдача «из рук в руки»):
 *
 *   pending → preparing → ready → completed
 *   pending | preparing | ready → cancelled (возврат баллов, причина обязательна)
 *   completed / cancelled — терминальные.
 *
 * Именованные действия оператора точки выдачи (всего три — больше и не нужно):
 *   «Подтвердить»  pending → preparing
 *   «Готов»         preparing → ready (генерируется pickupCode + уведомление/письмо)
 *   «Выдан»         ready → completed (админ вводит код студента — сверка здесь)
 *   «Отменить»      → cancelled с причиной (возврат баллов; актёр — в истории)
 *
 * Изменения против прежней версии:
 *   - К2/К3 (критические дефекты аудита): причина и changedById теперь
 *     передаются ВСЕГДА (именованные эндпоинты больше не «забывают» meta) —
 *     таймлайн знает, кто и почему переводил заказ;
 *   - К1: возврат баллов — ОТНОСИТЕЛЬНЫМ инкрементом (guard в БД);
 *   - отмена отменяет из любого нетерминального статуса и ВСЕГДА возвращает
 *     баллы (кто отменил и почему — в истории, студент видит просто «Отменён»);
 *   - код получения (вопрос 2): генерация при ready, сверка при completed.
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
  ): Promise<{ orderId: number; status: string; pickupCode?: string | null }> {
    const order = await this.orders.findById(orderId);
    if (!order) {
      throw new NotFoundDomainError(`Заказ #${orderId} не найден`);
    }

    // D8: причина отмены обязательна (инвариант Э5) — для любой стороны.
    if (toStatus === "cancelled" && !meta?.reason?.trim()) {
      throw new ValidationDomainError("Укажите причину отмены заказа");
    }

    // Вопрос 2: выдача только по коду студента. Легаси-заказы (готовые до
    // этой версии, pickupCode IS NULL) завершаются без сверки — обратной
    // совместимости иначе не добиться, новых таких заказов не появляется.
    if (toStatus === "completed" && order.pickupCode) {
      if (!meta?.pickupCode || meta.pickupCode !== order.pickupCode) {
        throw new ValidationDomainError(
          "Неверный код получения заказа — попросите студента показать код из уведомления",
        );
      }
    }

    const aggregate = new OrderAggregate({
      id: order.id,
      userId: order.userId,
      totalPoints: order.totalPoints,
      status: order.status as OrderStatus,
    });
    const fromStatus = aggregate.status;

    // Отмена возвращает баллы всегда: они уже списаны при checkout (D7).
    // Матрица гарантирует, что cancelled достижим только из нетерминальных.
    const refund = toStatus === "cancelled" && aggregate.isRefundableOnCancel();

    aggregate.transitionTo(toStatus);

    // Вопрос 2: код рождается вместе со статусом ready — одной транзакцией.
    const pickupCode = toStatus === "ready" ? generatePickupCode() : null;

    await this.uow.run(async (repos) => {
      // Э5: статус + таймлайн + cancelReason (+pickupCode при ready) —
      // одной записью репозитория.
      await repos.orders.updateStatus(orderId, toStatus, {
        changedById: meta?.changedById ?? null,
        reason: meta?.reason ?? null,
        pickupCode,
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
          `Возврат баллов: отмена заказа ${order.number ?? `#${orderId}`}`,
        );
        // К1: дельта-инкремент вместо абсолютных значений.
        await repos.users.applyPointsChange(user.id, {
          totalPointsDelta: history.points,
          lifetimePointsDelta: 0,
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

    // B-024: уведомление владельца о смене статуса (FA.02.02). При ready
    // событие несёт код получения — он попадает в текст уведомления.
    await this.bus.publish(
      new OrderStatusChanged(
        orderId,
        order.userId,
        fromStatus,
        toStatus,
        pickupCode,
      ),
    );

    return { orderId, status: toStatus, pickupCode };
  }
}
