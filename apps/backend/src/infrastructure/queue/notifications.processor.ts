/**
 * NotificationsProcessor — consumer очереди `notifications` (I-002).
 *
 * Джоба SendNotificationJob → запись in-app уведомления через
 * NOTIFICATIONS_REPOSITORY (тот же порт, что в NotificationsService).
 *
 * Канал "email" — заготовка: когда появится SMTP-провайдер, добавить
 * сюда вызов. Пока пишется только in-app, чтобы джоба была честной
 * (не падает, не теряется).
 */
import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  NOTIFICATIONS_REPOSITORY,
  type NotificationsRepositoryPort,
} from "../../application/ports/repository-tokens";
import type { SendNotificationJob } from "./queue.constants";

@Injectable()
export class NotificationsProcessor {
  private readonly logger = new Logger(NotificationsProcessor.name);

  constructor(
    @Inject(NOTIFICATIONS_REPOSITORY)
    private readonly notifications: NotificationsRepositoryPort,
  ) {}

  async handleSend(job: SendNotificationJob): Promise<void> {
    const wantsInApp = job.channels.includes("in-app");
    const wantsEmail = job.channels.includes("email");

    if (wantsInApp) {
      await this.notifications.create({
        userId: job.userId,
        title: job.title,
        message: job.body,
        type: "queue",
      });
    }

    if (wantsEmail) {
      // Фаза 3+: подключить SMTP-провайдер (nodemailer) сюда.
      // Пока — пометка в логе, джоба завершается успешно.
      this.logger.log(
        `[notifications] email для ${job.userId} отложен: SMTP-провайдер не подключён (I-002 groundwork)`,
      );
    }
  }
}
