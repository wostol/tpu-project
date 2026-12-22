/**
 * NotificationsProcessor — consumer очереди `notifications` (I-002, Р4).
 *
 * Джоба SendNotificationJob → два канала:
 *   • in-app — запись в таблицу Notification через NOTIFICATIONS_REPOSITORY
 *     (тот же порт, что в NotificationsService);
 *   • email  — Р4 (B-203): реальная отправка по шаблону через MailService
 *     (корпоративный SMTP ТПУ, D22). ЗАГОТОВКА I-002 ЗАКРЫТА.
 *
 * Изоляция каналов: упавшее письмо не роняет in-app (пишем ошибку в лог);
 * при работе через BullMQ неудачная джоба уходит на ретрай (attempts: 3).
 * В in-app части тогда возможен дубль — от дублей защищает dedupeKey
 * (UNIQUE в БД, P2).
 */
import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  NOTIFICATIONS_REPOSITORY,
  type NotificationsRepositoryPort,
} from "../../application/ports/repository-tokens";
import { MailService } from "../mail/mail.service";
import type { SendNotificationJob } from "./queue.constants";

@Injectable()
export class NotificationsProcessor {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    @Inject(NOTIFICATIONS_REPOSITORY)
    private readonly notifications: NotificationsRepositoryPort,
    private readonly mail: MailService,
  ) {}

  async handleSend(job: SendNotificationJob): Promise<void> {
    const wantsInApp = job.channels.includes("in-app");
    const wantsEmail = job.channels.includes("email");

    // In-app первым: транзакционное уведомление важнее доставки письма.
    if (wantsInApp) {
      await this.notifications.create({
        userId: job.userId,
        title: job.title,
        message: job.body,
        type: "queue",
        ...(job.dedupeKey ? { dedupeKey: job.dedupeKey } : {}),
      });
    }

    if (wantsEmail) {
      if (!job.email) {
        // Джоба без шаблона (title/body как текст) — не теряем, логируем.
        this.logger.warn(
          `[notifications] email для ${job.userId}: нет шаблона в джобе — отправка пропущена`,
        );
        return;
      }
      try {
        const result = await this.mail.sendOrderEmail(
          job.userId,
          job.email.template,
          job.email.orderId,
        );
        this.logger.log(
          `[notifications] email «${result.subject}» → ${result.to} (${result.transport})`,
        );
      } catch (err) {
        // Письмо не должно ронять остальную джобу (изоляция каналов).
        this.logger.error(
          `[notifications] email ${job.email.template} для заказа #${job.email.orderId} не отправлен: ${err instanceof Error ? err.message : String(err)}`,
        );
        throw err; // ретрай BullMQ подхватит; в dev (inline) — прокинется вызывающему
      }
    }
  }
}
