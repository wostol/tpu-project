/**
 * ScheduledJobsProcessor — consumer очереди `scheduled-jobs` (I-002).
 *
 * Повторяющиеся cron-джобы BullMQ (регистрируются в queue.workers.ts):
 *
 *   event-reminders (ежедневно в 09:00)
 *     I-002: напоминание зарегистрированным за день до старта.
 *     Идемпотентно: повторная рассылка (dedupe) — пометка в Redis
 *     `reminder:{eventId}` с TTL 48 часов.
 *
 * (Q5 аудита: задача orders-auto-complete удалена вместе со статусом
 * picked_up — «Выдан» теперь фиксируется в момент передачи с кодом
 * получения, без автоматики.)
 */
import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  EVENTS_REPOSITORY,
  NOTIFICATIONS_REPOSITORY,
  type EventsRepositoryPort,
  type NotificationsRepositoryPort,
} from "../../application/ports/repository-tokens";
import type Redis from "ioredis";
import { REDIS_CLIENT } from "../cache/redis.tokens";

@Injectable()
export class ScheduledJobsProcessor {
  private readonly logger = new Logger(ScheduledJobsProcessor.name);

  constructor(
    @Inject(EVENTS_REPOSITORY) private readonly events: EventsRepositoryPort,
    @Inject(NOTIFICATIONS_REPOSITORY)
    private readonly notifications: NotificationsRepositoryPort,
    @Inject(REDIS_CLIENT) private readonly redis: Redis | null,
  ) {}

  /**
   * I-002: напоминания за день до мероприятия (ежедневно в 09:00).
   * Идемпотентность: ключ reminder:{eventId} в Redis на 48 часов.
   */
  async handleEventReminders(): Promise<number> {
    const all = await this.events.findAll();
    const now = Date.now();
    const horizonMs = 36 * 60 * 60 * 1000; // сутки вперёд (+запас)
    const upcoming = all.filter(
      (e) =>
        e.startDate instanceof Date &&
        e.startDate.getTime() > now &&
        e.startDate.getTime() - now < horizonMs,
    );

    let sent = 0;
    for (const event of upcoming) {
      if (await this.alreadyReminded(event.id)) continue;

      const withRegs = await this.events.findByIdWithRegistrations(event.id);
      const users = (withRegs?.registrations ?? []).filter(
        (r) => r.status === "registered",
      );
      const when = event.startDate.toLocaleString("ru-RU");
      for (const reg of users) {
        await this.notifications
          .create({
            userId: reg.userId,
            title: "Завтра мероприятие",
            message: `«${event.title}» начинается ${when}, ${event.location}.`,
            type: "reminder",
          })
          .catch(() => undefined);
        sent++;
      }
      await this.markReminded(event.id);
    }
    if (sent > 0) {
      this.logger.log(`[cron] Напоминаний о мероприятиях отправлено: ${sent}`);
    }
    return sent;
  }

  private async alreadyReminded(eventId: number): Promise<boolean> {
    if (!this.redis) return false;
    try {
      return (await this.redis.exists(`reminder:${eventId}`)) === 1;
    } catch {
      return false;
    }
  }

  private async markReminded(eventId: number): Promise<void> {
    if (!this.redis) return;
    try {
      await this.redis.set(`reminder:${eventId}`, "1", "EX", 48 * 3600);
    } catch {
      /* без ключа рассылка может повториться — не критично */
    }
  }
}
