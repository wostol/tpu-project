import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import type {
  NotificationsRepositoryPort,
  CreateNotificationData,
  NotificationRow,
} from "../../../../application/ports/repositories/notifications.repository.port";
import type { Notification } from "@prisma/client";
import { NotificationsStreamHub } from "../../../sse/notifications-stream.hub";

/**
 * PrismaNotificationsRepository — реализация NotificationsRepositoryPort
 * (B-025).
 *
 * ПОСЛЕ ЭТАПА 7 (миграция 20261212111500):
 *   • строка несёт диплинк (linkType/linkId) и readAt — пробрасываются
 *     наружу как есть (фронт строит навигацию из колокольчика);
 *   • markAsRead/markAllAsRead пишут readAt = now (факт времени прочтения;
 *     isRead остаётся быстрым флагом бейджа);
 *   • create с dedupeKey идемпотентен: повторное уведомление об одном
 *     факте (P2) молча пропускается (UNIQUE-индекс, P2002 → null).
 *
 * LIVE-УВЕДОМЛЕНИЯ (SSE): create() — единственная точка, через которую
 * проходят ВСЕ in-app уведомления (CQRS-обработчик доменных событий,
 * очередь BullMQ, отчёты), поэтому пуш в открытые SSE-потоки делается
 * именно здесь — сразу после коммита строки. Инвариант: use case'ы
 * публикуют доменные события ПОСЛЕ выхода из транзакции UnitOfWork
 * (см. create-order.use-case), значит к моменту emit строка уже
 * закоммичена и «фантомных» пушей при откате транзакции не бывает.
 * Дедуп-пропуск (null) НЕ транслируется — повторная публикация события
 * не должна мигать бейджем у клиента.
 */
@Injectable()
export class PrismaNotificationsRepository implements NotificationsRepositoryPort {
  constructor(
    @Inject(PrismaService) private readonly db: PrismaClientOrTx,
    private readonly streamHub: NotificationsStreamHub,
  ) {}

  async create(data: CreateNotificationData): Promise<NotificationRow | null> {
    let created: Notification;
    try {
      created = await this.db.notification.create({
        data: {
          userId: data.userId,
          title: data.title,
          message: data.message,
          type: data.type ?? "info",
          linkType: data.linkType ?? null,
          linkId: data.linkId ?? null,
          dedupeKey: data.dedupeKey ?? null,
        },
      });
    } catch (err) {
      // Э7 (P2): дубль факта уже уведомлён — пропускаем молча.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        return null;
      }
      throw err;
    }
    const row = this.toRow(created);
    // Строка закоммичена — теперь можно и в live-поток (см. комментарий
    // класса). Пуш не бросает исключений наружу (изоляция в хабе).
    this.streamHub.emit(row);
    return row;
  }

  async findByUser(
    userId: string,
    limit: number = 50,
  ): Promise<NotificationRow[]> {
    const rows = await this.db.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: limit,
    });
    return rows.map((r) => this.toRow(r));
  }

  /**
   * Постраничная выдача (центр уведомлений, аудит профиля P0): skip/take
   * + count — ровно как findByUserPaged истории баллов. unreadOnly —
   * фильтр «Непрочитанные» (where isRead: false).
   */
  async findByUserPaged(
    userId: string,
    page: number,
    limit: number,
    unreadOnly: boolean = false,
  ): Promise<{ items: NotificationRow[]; total: number }> {
    const where = { userId, ...(unreadOnly ? { isRead: false } : {}) };
    const skip = Math.max(0, (page - 1) * limit);
    const [rows, total] = await Promise.all([
      this.db.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      this.db.notification.count({ where }),
    ]);
    return { items: rows.map((r) => this.toRow(r)), total };
  }

  /** Честный бейдж: непрочитанные по всей истории, не по срезу панели. */
  async countUnread(userId: string): Promise<number> {
    return this.db.notification.count({
      where: { userId, isRead: false },
    });
  }

  async markAsRead(userId: string, id: number): Promise<void> {
    const notif = await this.db.notification.findFirst({
      where: { id, userId },
    });
    if (!notif) throw new Error("Уведомление не найдено");
    await this.db.notification.update({
      where: { id },
      // Э7: isRead (бейдж) + readAt (момент факта; у легаси NULL).
      data: { isRead: true, readAt: new Date() },
    });
  }

  async markAllAsRead(userId: string): Promise<void> {
    await this.db.notification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
  }

  async remove(userId: string, id: number): Promise<void> {
    const notif = await this.db.notification.findFirst({
      where: { id, userId },
    });
    if (!notif) throw new Error("Уведомление не найдено");
    await this.db.notification.delete({ where: { id } });
  }

  private toRow(r: Notification): NotificationRow {
    return {
      id: r.id,
      userId: r.userId,
      title: r.title,
      message: r.message,
      isRead: r.isRead,
      type: r.type,
      linkType: r.linkType,
      linkId: r.linkId,
      readAt: r.readAt,
      dedupeKey: r.dedupeKey,
      createdAt: r.createdAt,
    };
  }
}
