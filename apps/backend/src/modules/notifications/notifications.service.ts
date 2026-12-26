import { Injectable, NotFoundException } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import { Observable } from "rxjs";
import { NotificationsStreamHub } from "../../infrastructure/sse/notifications-stream.hub";
import type { NotificationRow } from "../../application/ports/repositories/notifications.repository.port";
import {
  NOTIFICATIONS_REPOSITORY,
  type NotificationsRepositoryPort,
} from "../../application/ports/repository-tokens";

/** Событие SSE-стрима: тип + данные (NestJS сериализует как `event:`/`data:`). */
export interface NotificationStreamEvent {
  type: "ready" | "notification" | "ping";
  data: unknown;
}

/** Период keepalive-пинга: < типичных 60с-таймаутов прокси (nginx, CF). */
const SSE_PING_MS = 25_000;

/**
 * NotificationsService — уведомления (query/команды, B-025: через порт) +
 * live-стрим SSE (GET /notifications/stream).
 */
@Injectable()
export class NotificationsService {
  constructor(
    @Inject(NOTIFICATIONS_REPOSITORY)
    private readonly notifications: NotificationsRepositoryPort,
    private readonly streamHub: NotificationsStreamHub,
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

  /* ─── LIVE-СТРИМ (SSE) ──────────────────────────────────────────────
   *
   * GET /api/notifications/stream — Server-Sent Events. Это ответ на
   * «как на крупных сайтах фронт слышит новую запись»: вместо опроса раз
   * в 60 секунд сервер сам проталкивает строку в открытое соединение
   * (~мгновенно после коммита). Схема событий:
   *
   *   event: ready          — соединение установлено; data.unread — честный
   *                           счётчик на момент подключения. Клиент по нему
   *                           делает ресинк (покрывает всё, что «случилось»
   *                           пока он был офлайн — Last-Event-ID тут не нужен).
   *   event: notification   — новая строка Notification (полный row).
   *                           Приходит ТОЛЬКО реальным созданным записям:
   *                           дедуп-пропуски хаб не транслирует.
   *   event: ping           — keepalive каждые 25с: прокси/nginx не рвут
   *                           соединение по idle-таймауту, клиент видит
   *                           «поток жив» (watchdog 90с во фронте).
   *
   * Teardown (закрытие вкладки, обрыв сети) отписывает соединение из
   * хаба — утечки листнеров нет. Аутентификация — httpOnly-cookie JWT
   * (JwtAuthGuard на контроллере), EventSource отправляет куки сам.
   */
  streamFor(userId: string): Observable<NotificationStreamEvent> {
    return new Observable<NotificationStreamEvent>((subscriber) => {
      let closed = false;

      const push = (row: NotificationRow) => {
        if (closed) return;
        subscriber.next({ type: "notification", data: row });
      };
      const unsubscribe = this.streamHub.subscribe(userId, push);

      // Ресинк-маркер: пока клиент переподключался, записи могли
      // появиться — честный счётчик клиенту для сверки бейджа.
      this.notifications
        .countUnread(userId)
        .then((unread) => {
          if (!closed) subscriber.next({ type: "ready", data: { unread } });
        })
        .catch(() => {
          /* ready — улучшение, не контракт: не рвём соединение из-за него */
        });

      const ping = setInterval(() => {
        if (!closed) subscriber.next({ type: "ping", data: Date.now() });
      }, SSE_PING_MS);

      return () => {
        closed = true;
        clearInterval(ping);
        unsubscribe();
      };
    });
  }
}
