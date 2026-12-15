import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import type {
  OrdersRepositoryPort,
  OrderRow,
  OrderTimelineRow,
  CreateOrderInput,
  StatusChangeMeta,
} from "../../../../application/ports/repositories/orders.repository.port";
import type {
  Order,
  OrderItem,
  OrderStatus,
  OrderStatusHistory,
} from "@prisma/client";

type OrderWithItems = Order & {
  items: OrderItem[];
  status: OrderStatus;
};

/**
 * PrismaOrdersRepository — реализация OrdersRepositoryPort (B-025).
 * Статус заказа хранится как FK на OrderStatus (B-020), наружу отдаётся
 * код статуса (строка) — домен не зависит от справочной таблицы.
 *
 * ПОСЛЕ ЭТАПА 5 (миграция 20261212110500):
 *   • createOrder пишет сквозной номер TPU-<год>-<№№№№> (advisory-lock
 *     по году внутри транзакции — гонки не дают дублей; уникальность
 *     держит индекс), снапшот точки выдачи (pickupPointId + pickupAddress,
 *     D17) и ПЕРВУЮ строку таймлайна (NULL → статус заказа);
 *   • updateStatus пишет строку OrderStatusHistory (from/to/кем/причина)
 *     и cancelReason при отмене/возврате — инвариант Э5;
 *   • OrderItem создаётся со снапшотами варианта: variantId + sizeLabel.
 */
@Injectable()
export class PrismaOrdersRepository implements OrdersRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  private readonly includeFull = {
    items: { orderBy: { id: "asc" } },
    status: true,
  } as const;

  private async statusIdByCode(code: string): Promise<number> {
    const status = await this.db.orderStatus.findUnique({ where: { code } });
    if (!status) {
      throw new Error(`Неизвестный статус заказа: ${code}`);
    }
    return status.id;
  }

  async findById(id: number): Promise<OrderRow | null> {
    const order = await this.db.order.findUnique({
      where: { id },
      include: this.includeFull,
    });
    return order ? this.toRow(order) : null;
  }

  async findByUserId(userId: string): Promise<OrderRow[]> {
    const orders = await this.db.order.findMany({
      where: { userId },
      include: this.includeFull,
      orderBy: { createdAt: "desc" },
    });
    return orders.map(this.toRow);
  }

  /** Аудит корзины §6: заказ по ключу идемпотентности checkout. */
  async findOrderByIdempotencyKey(key: string): Promise<OrderRow | null> {
    const order = await this.db.order.findUnique({
      where: { idempotencyKey: key },
      include: this.includeFull,
    });
    return order ? this.toRow(order) : null;
  }

  async createOrder(input: CreateOrderInput): Promise<OrderRow> {
    const statusId = await this.statusIdByCode(input.status);

    // D17: точка выдачи обязательна — снапшот адреса на момент заказа.
    const point = await this.db.pickupPoint.findUnique({
      where: { id: input.pickupPointId },
    });
    if (!point || !point.active) {
      throw new Error("Выберите активную точку выдачи");
    }

    // §3.6: сквозной номер заказа.
    const number = await this.nextNumber();

    const order = await this.db.order.create({
      data: {
        userId: input.userId,
        totalPoints: input.totalPoints,
        statusId,
        number,
        pickupPointId: point.id,
        pickupAddress: point.address,
        idempotencyKey: input.idempotencyKey ?? null,
        items: {
          create: input.items.map((i) => ({
            productId: i.productId,
            variantId: i.variantId,
            sizeLabel: i.sizeLabel,
            name: i.name,
            image: i.image,
            points: i.points,
            quantity: i.quantity,
            linePoints: i.linePoints,
          })),
        },
      },
      include: this.includeFull,
    });

    // §3.6: таймлайн начинается с создания (NULL → pending) — той же
    // записи; даты фактов у заказа ЕСТЬ только из истории.
    await this.db.orderStatusHistory.create({
      data: {
        orderId: order.id,
        fromStatusId: null,
        toStatusId: statusId,
        reason: "Заказ оформлен и оплачен баллами",
      },
    });

    return this.toRow(order);
  }

  async updateStatus(
    orderId: number,
    toStatus: string,
    meta?: StatusChangeMeta,
  ): Promise<void> {
    const order = await this.db.order.findUnique({
      where: { id: orderId },
      select: { statusId: true },
    });
    if (!order) {
      throw new Error(`Заказ #${orderId} не найден`);
    }
    const toStatusId = await this.statusIdByCode(toStatus);

    const isTerminalReason =
      toStatus === "cancelled" || toStatus === "refunded";
    await this.db.order.update({
      where: { id: orderId },
      data: {
        statusId: toStatusId,
        updatedAt: new Date(),
        // D8/D20: причина отмены/возврата — обязательна (инвариант Э5).
        ...(isTerminalReason && meta?.reason
          ? { cancelReason: meta.reason }
          : {}),
      },
    });

    // §3.6: строка таймлайна у КАЖДОГО перехода.
    await this.db.orderStatusHistory.create({
      data: {
        orderId,
        fromStatusId: order.statusId,
        toStatusId,
        changedById: meta?.changedById ?? null,
        reason: meta?.reason ?? null,
      },
    });
  }

  async findTimeline(orderId: number): Promise<OrderTimelineRow[]> {
    const rows = await this.db.orderStatusHistory.findMany({
      where: { orderId },
      include: {
        fromStatus: { select: { code: true } },
        toStatus: { select: { code: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    return rows.map((r) => this.toTimelineRow(r));
  }

  async findStalePickedUp(olderThan: Date): Promise<OrderRow[]> {
    const pickedUp = await this.db.orderStatus.findUnique({
      where: { code: "picked_up" },
    });
    if (!pickedUp) return [];
    const orders = await this.db.order.findMany({
      where: {
        statusId: pickedUp.id,
        updatedAt: { lt: olderThan },
      },
      include: this.includeFull,
    });
    return orders.map(this.toRow);
  }

  /**
   * Номер TPU-<год>-<№№№№>: advisory-lock на год — параллельные checkout
   * получают разные номера (каскад счётчиков не даёт дублей), уникальный
   * индекс Order.number — последняя линия обороны.
   */
  private async nextNumber(): Promise<string> {
    const year = new Date().getFullYear();
    await this.db.$executeRawUnsafe(
      `SELECT pg_advisory_xact_lock(hashtext('order_number_' || ${year}::text))`,
    );
    const rows: Array<{ c: number }> = await this.db.$queryRawUnsafe(
      `SELECT count(*)::int AS c FROM "Order" WHERE "number" LIKE 'TPU-' || ${year} || '-%'`,
    );
    const next = (rows[0]?.c ?? 0) + 1;
    return `TPU-${year}-${String(next).padStart(4, "0")}`;
  }

  private toRow(order: OrderWithItems): OrderRow {
    return {
      id: order.id,
      userId: order.userId,
      totalPoints: order.totalPoints,
      status: order.status.code,
      number: order.number,
      pickupPointId: order.pickupPointId,
      pickupAddress: order.pickupAddress,
      cancelReason: order.cancelReason,
      createdAt: order.createdAt,
      items: order.items.map((i) => ({
        id: i.id,
        productId: i.productId,
        variantId: i.variantId,
        sizeLabel: i.sizeLabel,
        name: i.name,
        image: i.image,
        points: i.points,
        quantity: i.quantity,
        linePoints: i.linePoints,
      })),
    };
  }

  private toTimelineRow(
    r: OrderStatusHistory & {
      fromStatus: { code: string } | null;
      toStatus: { code: string };
    },
  ): OrderTimelineRow {
    return {
      id: r.id,
      orderId: r.orderId,
      fromStatus: r.fromStatus?.code ?? null,
      toStatus: r.toStatus.code,
      changedById: r.changedById,
      reason: r.reason,
      createdAt: r.createdAt,
    };
  }
}
