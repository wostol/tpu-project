import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infrastructure/persistence/prisma/prisma.service";

/**
 * OrderLifecycleService — оформление и жизненный цикл заказа ПОСЛЕ ЭТАПА 5
 * (миграция 20261212110500_stage5_order_lifecycle, решение К4).
 *
 * Что изменила БД и что обязан делать код:
 *   • Точка выдачи (D17): checkout ОБЯЗАН выбрать активную PickupPoint и
 *     записать pickupPointId + снапшот pickupAddress (точка может переехать —
 *     снапшот держит историю). RESTRICT в БД: точку с заказами не удалить.
 *   • Сквозной номер (§3.6): TPU-<год>-<порядковый>, UNIQUE. Генерация —
 *     advisory-lock по году + счётчик существующих номеров года (гонки двух
 *     параллельных checkout дают разные номера; уникальность держит индекс).
 *   • Таймлайн (§3.6): каждый переход статуса пишет OrderStatusHistory
 *     (from/to, кем, когда, причина) — ЕДИНСТВЕННЫЙ источник дат фактов для
 *     аналитики и карточки заказа в ЛК. Создание заказа пишет первую строку
 *     (NULL → pending) той же транзакцией.
 *   • Переходы (К4, 8 кодов): валидирует код (жёсткой state-machine в БД
 *     нет — D7): pending → processing → preparing → ready → picked_up →
 *     completed; пользователю можно отменить из pending (cancelled, D8);
 *     админ-отмена с возвратом из processing/preparing/ready (refunded, D20).
 *   • Возврат (D20): баллы возвращаются на баланс (PointsHistory
 *     entryType='refund', relatedOrderId), остаток вариантов восстанавливается.
 *   • Напоминание (D19): кнопка админа «напомнить о выдаче» — письмо (SMTP,
 *     отдельный модуль), pickupReminderCount+1, pickupReminderSentAt.
 *     НИКАКИХ cron-автоотмен.
 */

/** Карта допустимых переходов (К4). Ключ — текущий статус. */
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  pending: ["processing", "cancelled"],
  processing: ["preparing", "refunded"],
  preparing: ["ready", "refunded"],
  ready: ["picked_up", "refunded"],
  picked_up: ["completed"],
  completed: [],
  cancelled: [],
  refunded: [],
};

/** Статусы, из которых админ может оформить возврат (D20). */
const REFUNDABLE = new Set(["processing", "preparing", "ready"]);

interface CheckoutItemInput {
  variantId: number;
  quantity: number;
}

@Injectable()
export class OrderLifecycleService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Оформление заказа: снапшоты, точка выдачи, номер, история статуса —
   * одна транзакция. Баллы списываются здесь же (D7: оплата в один шаг).
   */
  async checkout(
    userId: string,
    items: CheckoutItemInput[],
    pickupPointId: number,
  ) {
    if (items.length === 0) {
      throw new BadRequestException("Корзина пуста");
    }
    return this.prisma.$transaction(async (tx) => {
      // Точка выдачи обязательна (D17) — только активная.
      const point = await tx.pickupPoint.findUnique({
        where: { id: pickupPointId },
      });
      if (!point || !point.active) {
        throw new BadRequestException("Выберите активную точку выдачи");
      }

      // Варианты со снапшотами товара (имя/картинка/цена фиксируются).
      const variantIds = items.map((i) => i.variantId);
      const variants = await tx.shopItemVariant.findMany({
        where: { id: { in: variantIds } },
        include: {
          size: true,
          item: { select: { id: true, name: true, image: true, points: true } },
        },
      });
      const byId = new Map(variants.map((v) => [v.id, v]));

      let totalPoints = 0;
      const lines: Array<{
        productId: number;
        variantId: number;
        name: string;
        image: string;
        points: number;
        quantity: number;
        linePoints: number;
        sizeLabel: string;
      }> = [];

      for (const item of items) {
        const variant = byId.get(item.variantId);
        if (!variant) {
          throw new BadRequestException(`Вариант ${item.variantId} не найден`);
        }
        const qty = Math.floor(item.quantity);
        if (qty <= 0) {
          throw new BadRequestException("Количество должно быть больше нуля");
        }
        // Списание остатка варианта (Э3): атомарный условный декремент —
        // нехватка → count=0 → ошибка, откат всей транзакции.
        const taken = await tx.shopItemVariant.updateMany({
          where: { id: variant.id, stock: { gte: qty } },
          data: { stock: { decrement: qty } },
        });
        if (taken.count === 0) {
          throw new ConflictException(
            `«${variant.item.name}» (${variant.size.name}): нет столько на складе`,
          );
        }
        const points = variant.item.points * qty;
        totalPoints += points;
        lines.push({
          productId: variant.item.id,
          variantId: variant.id,
          name: variant.item.name,
          image: variant.item.image ?? "",
          points: variant.item.points,
          quantity: qty,
          linePoints: points,
          // Снапшот подписи размера (Э3, D16).
          sizeLabel: variant.size.name,
        });
      }

      // Баланс: хватает ли баллов (D7).
      const user = await tx.user.findUnique({
        where: { id: userId },
        select: { totalPoints: true },
      });
      if (!user || user.totalPoints < totalPoints) {
        throw new BadRequestException("Недостаточно баллов");
      }

      // Сквозной номер: advisory-lock на год + счётчик номеров года.
      const number = await this.nextNumber(tx);

      const pending = await tx.orderStatus.findUniqueOrThrow({
        where: { code: "pending" },
        select: { id: true },
      });

      const order = await tx.order.create({
        data: {
          userId,
          statusId: pending.id,
          totalPoints,
          pickupPointId: point.id,
          pickupAddress: point.address, // снапшот адреса (D17)
          number,
        },
      });

      await tx.orderItem.createMany({
        data: lines.map((l) => ({ ...l, orderId: order.id })),
      });

      // Оплата (D7): списание баллов + запись журнала.
      await tx.user.update({
        where: { id: userId },
        data: { totalPoints: { decrement: totalPoints } },
      });
      await tx.pointsHistory.create({
        data: {
          userId,
          points: -totalPoints,
          reason: `Заказ ${number}`,
          entryType: "purchase",
          relatedOrderId: order.id,
        },
      });

      // Таймлайн: первая строка (создание, NULL → pending) — сразу.
      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          fromStatusId: null,
          toStatusId: pending.id,
          changedById: null, // система
          reason: "Заказ оформлен и оплачен баллами",
        },
      });

      return { id: order.id, number, totalPoints };
    });
  }

  /**
   * Перевод статуса (админ): валидация по карте К4 + строка истории.
   * Отмена пользователем — cancelByUser, возврат — refundByAdmin.
   */
  async advanceStatus(
    orderId: number,
    toCode: string,
    adminId: string,
    reason?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { status: true },
      });
      if (!order) throw new NotFoundException("Заказ не найден");

      const fromCode = order.status.code;
      if (!ALLOWED_TRANSITIONS[fromCode]?.includes(toCode)) {
        throw new BadRequestException(
          `Недопустимый переход статуса: ${fromCode} → ${toCode}`,
        );
      }

      const toStatus = await tx.orderStatus.findUniqueOrThrow({
        where: { code: toCode },
        select: { id: true },
      });
      await tx.order.update({
        where: { id: orderId },
        data: { statusId: toStatus.id },
      });
      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatusId: order.statusId,
          toStatusId: toStatus.id,
          changedById: adminId,
          reason: reason ?? null,
        },
      });
      return { from: fromCode, to: toCode };
    });
  }

  /**
   * Отмена пользователем (D8): только из pending, причина обязательна,
   * баллы возвращаются, остатки вариантов восстанавливаются.
   */
  async cancelByUser(orderId: number, userId: string, reason: string) {
    if (!reason?.trim()) {
      throw new BadRequestException("Укажите причину отмены");
    }
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { status: true, items: true },
      });
      if (!order) throw new NotFoundException("Заказ не найден");
      if (order.userId !== userId) {
        throw new ForbiddenException("Это не ваш заказ");
      }
      if (order.status.code !== "pending") {
        throw new BadRequestException(
          "Отменить можно только заказ, ожидающий подтверждения",
        );
      }

      await this.restoreStockAndRefund(tx, order, reason);
      const cancelled = await tx.orderStatus.findUniqueOrThrow({
        where: { code: "cancelled" },
        select: { id: true },
      });
      await tx.order.update({
        where: { id: orderId },
        data: { statusId: cancelled.id, cancelReason: reason },
      });
      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatusId: order.statusId,
          toStatusId: cancelled.id,
          changedById: userId,
          reason,
        },
      });
      return { ok: true };
    });
  }

  /**
   * Возврат (D20, админ): из processing/preparing/ready, причина обязательна,
   * баллы и остатки возвращаются, статус refunded (не cancelled — К4:
   * терминалы разные: у них разные акторы и отчётность).
   */
  async refundByAdmin(orderId: number, adminId: string, reason: string) {
    if (!reason?.trim()) {
      throw new BadRequestException("Укажите причину возврата");
    }
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { status: true, items: true },
      });
      if (!order) throw new NotFoundException("Заказ не найден");
      if (!REFUNDABLE.has(order.status.code)) {
        throw new BadRequestException(
          `Возврат невозможен из статуса «${order.status.code}»`,
        );
      }

      await this.restoreStockAndRefund(tx, order, reason);
      const refunded = await tx.orderStatus.findUniqueOrThrow({
        where: { code: "refunded" },
        select: { id: true },
      });
      await tx.order.update({
        where: { id: orderId },
        data: { statusId: refunded.id, cancelReason: reason },
      });
      await tx.orderStatusHistory.create({
        data: {
          orderId,
          fromStatusId: order.statusId,
          toStatusId: refunded.id,
          changedById: adminId,
          reason,
        },
      });
      return { ok: true };
    });
  }

  /**
   * Напоминание о выдаче (D19): админ жмёт кнопку — письмо уходит
   * почтовым модулем (SMTP ТПУ), счётчик и отметка времени здесь.
   * Автоотмен по таймеру НЕТ (решение D19).
   */
  async sendPickupReminder(orderId: number) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: { status: true },
    });
    if (!order) throw new NotFoundException("Заказ не найден");
    if (order.status.code !== "ready") {
      throw new BadRequestException(
        "Напомнить можно только о готовом к выдаче заказе",
      );
    }
    return this.prisma.order.update({
      where: { id: orderId },
      data: {
        pickupReminderCount: { increment: 1 },
        pickupReminderSentAt: new Date(),
      },
      select: {
        id: true,
        number: true,
        pickupReminderCount: true,
        pickupReminderSentAt: true,
      },
    });
  }

  /** Таймлайн заказа для карточки в ЛК (даты фактов — только отсюда). */
  async getTimeline(orderId: number, userId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, userId: true },
    });
    if (!order || order.userId !== userId) {
      throw new NotFoundException("Заказ не найден");
    }
    return this.prisma.orderStatusHistory.findMany({
      where: { orderId },
      include: {
        fromStatus: { select: { code: true, name: true } },
        toStatus: { select: { code: true, name: true } },
      },
      orderBy: { createdAt: "asc" },
    });
  }

  /**
   * Возврат баллов + восстановление остатков (общее для cancel/refund).
   * PointsHistory entryType='refund' со связью relatedOrderId (Э1).
   */
  private async restoreStockAndRefund(
    tx: Prisma.TransactionClient,
    order: {
      id: number;
      userId: string;
      totalPoints: number;
      number: string | null;
      items: Array<{ variantId: number | null; quantity: number }>;
    },
    reason: string,
  ) {
    for (const item of order.items) {
      if (item.variantId != null) {
        await tx.shopItemVariant.update({
          where: { id: item.variantId },
          data: { stock: { increment: item.quantity } },
        });
      }
    }
    if (order.totalPoints > 0) {
      await tx.user.update({
        where: { id: order.userId },
        data: { totalPoints: { increment: order.totalPoints } },
      });
      await tx.pointsHistory.create({
        data: {
          userId: order.userId,
          points: order.totalPoints,
          reason: `Возврат по заказу ${order.number ?? order.id}`,
          entryType: "refund",
          relatedOrderId: order.id,
        },
      });
    }
  }

  /**
   * Номер TPU-<год>-<№№№№>: advisory-lock на год (гонки не дают дублей),
   * счётчик — число номеров этого года (бэкфилл Э5 делал их плотными).
   * Уникальный индекс Order_number_key — последняя линия обороны.
   */
  private async nextNumber(tx: Prisma.TransactionClient): Promise<string> {
    const year = new Date().getFullYear();
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('order_number_' || ${year}::text))`;
    const rows = await tx.$queryRaw<{ c: number }[]>`
      SELECT count(*)::int AS c FROM "Order"
      WHERE "number" LIKE 'TPU-' || ${year}::text || '-%'`;
    const next = (rows[0]?.c ?? 0) + 1;
    return `TPU-${year}-${String(next).padStart(4, "0")}`;
  }
}
