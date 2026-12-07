/**
 * ScheduledJobsProcessor — consumer очереди `scheduled-jobs` (I-002).
 *
 * Повторяющиеся cron-джобы BullMQ (регистрируются в queue.workers.ts):
 *
 *   orders-auto-complete (раз в 10 минут)
 *     B-020: заказы в picked_up старше 24 часов → completed.
 *     Логика — та же, что в in-process OrderCompletionScheduler
 *     (который остаётся fallback-ом для dev без Redis).
 *
 *   event-reminders (ежедневно в 09:00)
 *     I-002: напоминание зарегистрированным за день до старта.
 *     Идемпотентно: повторная рассылка (dedupe) — пометка в Redis
 *     `reminder:{eventId}` с TTL 48 часов.
 */
import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  EVENTS_REPOSITORY,
  NOTIFICATIONS_REPOSITORY,
  ORDERS_REPOSITORY,
  type EventsRepositoryPort,
  type NotificationsRepositoryPort,
  type OrdersRepositoryPort,
} from "../../application/ports/repository-tokens";
import { TransitionOrderUseCase } from "../../application/use-cases/shop/transition-order.use-case";
import type Redis from "ioredis";
import { REDIS_CLIENT } from "../cache/redis.tokens";

@Injectable()
export class ScheduledJobsProcessor {
  private readonly logger = new Logger(ScheduledJobsProcessor.name);

  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepositoryPort,
    private readonly transitionOrder: TransitionOrderUseCase,
    @Inject(EVENTS_REPOSITORY) private readonly events: EventsRepositoryPort,
    @Inject(NOTIFICATIONS_REPOSITORY)
    private readonly notifications: NotificationsRepositoryPort,
    @Inject(REDIS_CLIENT) private readonly redis: Redis | null,
  ) {}

  /** B-020: авто-завершение заказов (крон раз в 10 минут). */
  async handleOrdersAutoComplete(): Promise<number> {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const stale = await this.orders.findStalePickedUp(cutoff);
    let completed = 0;
    for (const order of stale) {
      try {
        await this.transitionOrder.execute(order.id, "completed");
        completed++;
      } catch (err) {
        this.logger.error(
          `Order #${order.id} auto-complete failed: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
    if (completed > 0) {
      this.logger.log(`[cron] Авто-завершено заказов: ${completed}`);
    }
    return completed;
  }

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
