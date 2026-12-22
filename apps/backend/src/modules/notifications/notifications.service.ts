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
