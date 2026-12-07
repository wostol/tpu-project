import { Inject, Injectable } from "@nestjs/common";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import type {
  OrdersRepositoryPort,
  OrderRow,
  CreateOrderInput,
} from "../../../../application/ports/repositories/orders.repository.port";
import type { Order, OrderItem, OrderStatus } from "@prisma/client";

type OrderWithItems = Order & { items: OrderItem[]; status: OrderStatus };

/**
 * PrismaOrdersRepository — реализация OrdersRepositoryPort (B-025).
 * Статус заказа хранится как FK на OrderStatus (B-020), наружу отдаётся
 * код статуса (строка) — домен не зависит от справочной таблицы.
 */
@Injectable()
export class PrismaOrdersRepository implements OrdersRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  async findById(id: number): Promise<OrderRow | null> {
    const order = await this.db.order.findUnique({
      where: { id },
      include: { items: { orderBy: { id: "asc" } }, status: true },
    });
    return order ? this.toRow(order) : null;
  }

  async findByUserId(userId: string): Promise<OrderRow[]> {
    const orders = await this.db.order.findMany({
      where: { userId },
      include: { items: { orderBy: { id: "asc" } }, status: true },
      orderBy: { createdAt: "desc" },
    });
    return orders.map(this.toRow);
  }

  async createOrder(input: CreateOrderInput): Promise<OrderRow> {
    const status = await this.db.orderStatus.findUnique({
      where: { code: input.status },
    });
    if (!status) {
      throw new Error(`Неизвестный статус заказа: ${input.status}`);
    }
    const order = await this.db.order.create({
      data: {
        userId: input.userId,
        totalPoints: input.totalPoints,
        statusId: status.id,
        items: { create: input.items },
      },
      include: { items: true, status: true },
    });
    return this.toRow(order);
  }

  async updateStatus(orderId: number, toStatus: string): Promise<void> {
    const status = await this.db.orderStatus.findUnique({
      where: { code: toStatus },
    });
    if (!status) {
      throw new Error(`Неизвестный статус заказа: ${toStatus}`);
    }
    await this.db.order.update({
      where: { id: orderId },
      data: { statusId: status.id, updatedAt: new Date() },
    });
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
      include: { items: true, status: true },
    });
    return orders.map(this.toRow);
  }

  private toRow(order: OrderWithItems): OrderRow {
    return {
      id: order.id,
      userId: order.userId,
      totalPoints: order.totalPoints,
      status: order.status.code,
      createdAt: order.createdAt,
      items: order.items.map((i) => ({
        id: i.id,
        productId: i.productId,
        name: i.name,
        image: i.image,
        points: i.points,
        quantity: i.quantity,
        linePoints: i.linePoints,
      })),
    };
  }
}
