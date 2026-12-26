/**
 * NotificationsRepositoryPort — порт репозитория уведомлений (B-025).
 *
 * ПОСЛЕ ЭТАПА 7 (миграция 20261212111500):
 *   • Notification несёт диплинк (linkType: order|event|team|achievement,
 *     linkId) — навигация из колокольчика в сущность (не FK осознанно);
 *   • readAt — момент прочтения (isRead остаётся быстрым флагом бейджа;
 *     у легаси-прочитанных NULL — время неизвестно, не фальсифицируем);
 *   • dedupeKey (UNIQUE) — защита от повторных уведомлений об одном
 *     факте (P2): дубль молча пропускается.
 */

export interface CreateNotificationData {
  userId: string;
  title: string;
  message: string;
  type?: string;
  /** Э7: диплинк на сущность (order | event | team | achievement). */
  linkType?: "order" | "event" | "team" | "achievement" | null;
  linkId?: number | null;
  /** Э7 (P2): ключ дедупликации повторных уведомлений об одном факте. */
  dedupeKey?: string | null;
}

export interface NotificationRow {
  id: number;
  userId: string;
  title: string;
  message: string;
  isRead: boolean;
  type: string;
  linkType: string | null;
  linkId: number | null;
  readAt: Date | null;
  /** Э7 (P2): ключ дедупликации (для отладки повторных уведомлений). */
  dedupeKey: string | null;
  createdAt: Date;
}

export interface NotificationsRepositoryPort {
  /**
   * Создать уведомление. Возвращает СОЗДАННУЮ строку или null, когда
   * запись молча пропущена по dedupeKey (P2: факт уже уведомлён).
   *
   * Почему не void: SSE-стрим (GET /notifications/stream) пушит строку
   * в открытые соединения пользователя сразу после коммита — вызывающей
   * стороне (и инфраструктуре) нужно знать, ЧТО записалось и записалось
   * ли вообще. Дедуп-нулл не транслируется в поток: повторная публикация
   * события не должна «мигать» бейджем у клиента.
   */
  create(data: CreateNotificationData): Promise<NotificationRow | null>;
  findByUser(userId: string, limit?: number): Promise<NotificationRow[]>;
  /**
   * Центр уведомлений (аудит профиля, P0): постраничная выдача полной
   * истории — контракт зеркалит findByUserPaged истории баллов
   * ({items, total}); семантика «unreadOnly» — where isRead: false.
   */
  findByUserPaged(
    userId: string,
    page: number,
    limit: number,
    unreadOnly?: boolean,
  ): Promise<{ items: NotificationRow[]; total: number }>;
  /**
   * Честный бейдж непрочитанных (аудит, паттерн 4.2): счётчик считается
   * по ВСЕЙ истории, а не по видимой части колокольчика.
   */
  countUnread(userId: string): Promise<number>;
  /** Э7: отметка прочтения — isRead + readAt (момент факта). */
  markAsRead(userId: string, id: number): Promise<void>;
  markAllAsRead(userId: string): Promise<void>;
  remove(userId: string, id: number): Promise<void>;
}
