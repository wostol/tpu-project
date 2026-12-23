import { Injectable, NotFoundException } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import {
  NOTIFICATIONS_REPOSITORY,
  type NotificationsRepositoryPort,
} from "../../application/ports/repository-tokens";

/**
 * NotificationsService — уведомления (query/команды, B-025: через порт).
 */
@Injectable()
export class NotificationsService {
  constructor(
    @Inject(NOTIFICATIONS_REPOSITORY)
    private readonly notifications: NotificationsRepositoryPort,
  ) {}

  async getAll(userId: string, limit: number = 50) {
    return this.notifications.findByUser(userId, limit);
  }

  /**
   * Центр уведомлений (аудит профиля, P0): постраничный контракт
   * {items, total, page, limit, totalPages, totalUnread} — как у
   * GET /profile/points. totalUnread — честный бейдж по всей истории
   * (не зависит от фильтра: считаем до фильтрации).
   */
  async getPaged(
    userId: string,
    page: number = 1,
    limit: number = 20,
    unreadOnly: boolean = false,
  ) {
    const { items, total } = await this.notifications.findByUserPaged(
      userId,
      page,
      limit,
      unreadOnly,
    );
    const totalUnread = await this.notifications.countUnread(userId);
    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      totalUnread,
    };
  }

  /** Лёгкий счётчик для бейджа колокольчика и зоны «Требует внимания». */
  async getUnreadCount(userId: string) {
    const totalUnread = await this.notifications.countUnread(userId);
    return { totalUnread };
  }

  async markAsRead(userId: string, id: number) {
    try {
      await this.notifications.markAsRead(userId, id);
    } catch {
      throw new NotFoundException("Уведомление не найдено");
    }
    return { success: true };
  }

  async markAllAsRead(userId: string) {
    await this.notifications.markAllAsRead(userId);
    return { success: true };
  }

  async delete(userId: string, id: number) {
    try {
      await this.notifications.remove(userId, id);
    } catch {
      throw new NotFoundException("Уведомление не найдено");
    }
    return { success: true };
  }
}
