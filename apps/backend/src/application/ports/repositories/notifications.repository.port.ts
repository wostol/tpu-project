/**
 * NotificationsRepositoryPort — порт репозитория уведомлений (B-025).
 */

export interface CreateNotificationData {
  userId: string;
  title: string;
  message: string;
  type?: string;
}

export interface NotificationsRepositoryPort {
  create(data: CreateNotificationData): Promise<void>;
  findByUser(userId: string, limit?: number): Promise<unknown[]>;
  markAsRead(userId: string, id: number): Promise<void>;
  markAllAsRead(userId: string): Promise<void>;
  remove(userId: string, id: number): Promise<void>;
}
