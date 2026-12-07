import { Inject, Injectable } from "@nestjs/common";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import type {
  NotificationsRepositoryPort,
  CreateNotificationData,
} from "../../../../application/ports/repositories/notifications.repository.port";

/**
 * PrismaNotificationsRepository — реализация NotificationsRepositoryPort
 * (B-025).
 */
@Injectable()
export class PrismaNotificationsRepository implements NotificationsRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  async create(data: CreateNotificationData): Promise<void> {
    await this.db.notification.create({ data });
  }

  async findByUser(userId: string, limit: number = 50): Promise<unknown[]> {
    return this.db.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
  }

  async markAsRead(userId: string, id: number): Promise<void> {
    const notif = await this.db.notification.findFirst({
      where: { id, userId },
    });
    if (!notif) throw new Error("Уведомление не найдено");
    await this.db.notification.update({
      where: { id },
      data: { isRead: true },
    });
  }

  async markAllAsRead(userId: string): Promise<void> {
    await this.db.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true },
    });
  }

  async remove(userId: string, id: number): Promise<void> {
    const notif = await this.db.notification.findFirst({
      where: { id, userId },
    });
    if (!notif) throw new Error("Уведомление не найдено");
    await this.db.notification.delete({ where: { id } });
  }
}
