import { Inject, Injectable, Logger } from "@nestjs/common";
import { IEventHandler, EventsHandler } from "@nestjs/cqrs";
import {
  NOTIFICATIONS_REPOSITORY,
  type NotificationsRepositoryPort,
} from "../ports/repository-tokens";
import { PointsAwarded } from "../../domain/user/events/points-awarded.event";
import { LevelUp } from "../../domain/user/events/level-up.event";
import { AchievementAwarded } from "../../domain/user/events/achievement-awarded.event";
import { AttendanceMarked } from "../../domain/event/events/attendance-marked.event";
import { UserRegisteredForEvent } from "../../domain/event/events/user-registered-for-event.event";
import { OrderStatusChanged } from "../../domain/order/events/order-status-changed.event";
import { QueueService } from "../../infrastructure/queue/queue.service";

/**
 * NotificationHandler — in-app уведомления на доменные события (B-024) +
 * Р4 (B-203): письма о заказе по шаблонам через очередь (SMTP ТПУ, D22).
 *
 * Диаграмма 2: [NotificationHandler] → отправляет email/in-app.
 * Email-доставка — очередь notifications (I-002): «заказ оформлен» (→
 * pending), «готов к выдаче» (→ ready). Напоминание о выдаче — отдельное
 * действие админа (SendPickupReminderUseCase, D19), не событие.
 *
 * Изолирован (дорожная карта: обработчик «не падает вместе с основным
 * flow»): любая ошибка логируется и НЕ ломает начисление баллов.
 * Плюс изоляция на уровне шины: cqrs направляет ошибки в
 * UnhandledExceptionBus, не в HTTP-ответ.
 */
@EventsHandler(
  PointsAwarded,
  LevelUp,
  AchievementAwarded,
  AttendanceMarked,
  UserRegisteredForEvent,
  OrderStatusChanged,
)
@Injectable()
export class NotificationHandler implements IEventHandler<
  | PointsAwarded
  | LevelUp
  | AchievementAwarded
  | AttendanceMarked
  | UserRegisteredForEvent
  | OrderStatusChanged
> {
  private readonly logger = new Logger(NotificationHandler.name);

  constructor(
    @Inject(NOTIFICATIONS_REPOSITORY)
    private readonly notifications: NotificationsRepositoryPort,
    private readonly queues: QueueService,
  ) {}

  async handle(
    event:
      | PointsAwarded
      | LevelUp
      | AchievementAwarded
      | AttendanceMarked
      | UserRegisteredForEvent
      | OrderStatusChanged,
  ): Promise<void> {
    try {
      if (event instanceof PointsAwarded) {
        await this.notifications.create({
          userId: event.userId,
          title: "Баллы начислены",
          message: `${event.reason} — начислено ${event.points} баллов. Новый баланс: ${event.newLifetimeBalance}.`,
          type: "success",
        });
        return;
      }

      if (event instanceof LevelUp) {
        await this.notifications.create({
          userId: event.userId,
          title: "Новый уровень!",
          message: `Поздравляем! Вы достигли уровня «${event.toLevelName}»${event.prizes.length ? `. Приз: ${event.prizes.join(", ")}` : ""}`,
          type: "success",
        });
        return;
      }

      if (event instanceof AchievementAwarded) {
        // Э7: диплинк на витрину достижений; дедупликация — ачивка
        // выдаётся один раз (UNIQUE userId+achievementId), ключ фиксирован.
        await this.notifications.create({
          userId: event.userId,
          title: "Новое достижение",
          message: `Вы получили достижение «${event.title}». ${event.description}`,
          type: "success",
          linkType: "achievement",
          dedupeKey: `achievement:${event.userId}:${event.code}`,
        });
        return;
      }

      if (event instanceof UserRegisteredForEvent) {
        // Э7: диплинк на карточку события. Дедупликации НЕТ — повторный
        // вход после отмены легитимно уведомляет заново (D6).
        await this.notifications.create({
          userId: event.userId,
          title: "Регистрация подтверждена",
          message: `Вы ${event.isCaptain ? "назначены капитаном на" : "зарегистрированы на"} «${event.eventTitle}»${event.registrationType === "fan" ? " (болельщик)" : ""}`,
          type: "success",
          linkType: "event",
          linkId: event.eventId,
        });
        return;
      }

      if (event instanceof OrderStatusChanged) {
        // Э7: диплинк на карточку заказа; дедуп — один статус одного
        // заказа уведомляет один раз (P2: повторные публикации молча
        // пропускаются UNIQUE dedupeKey).
        //
        // Вопрос 2 аудита: при переходе в ready уведомление несёт КОД
        // ПОЛУЧЕНИЯ — студент называет его при выдаче, админ сверяет
        // (POST /orders/:id/complete с кодом).
        const isReady = event.toStatus === "ready";
        const codeLine = event.pickupCode
          ? ` Код получения: ${event.pickupCode} — назовите его при выдаче.`
          : "";
        await this.notifications.create({
          userId: event.userId,
          title: isReady ? "Заказ готов к выдаче" : "Статус заказа изменён",
          message: `Заказ #${event.orderId}: ${this.statusLabel(event.fromStatus)} → ${this.statusLabel(event.toStatus)}.${codeLine}`,
          type: isReady ? "success" : "info",
          linkType: "order",
          linkId: event.orderId,
          dedupeKey: `order:${event.orderId}:${event.toStatus}`,
        });

        // Р4 (B-203, D22): письма по шаблонам — «заказ оформлен» (→
        // pending) и «готов к выдаче» (→ ready). Через очередь: с Redis —
        // асинхронно с ретраями, без Redis (dev) — инлайн в лог/SMTP.
        // Внутри try внешнего уровня: письмо не роняет бизнес-флоу.
        // (Код получения в письмо грузится из БД в момент отправки —
        // MailService.loadOrderEmailData.)
        const emailTemplate =
          event.toStatus === "pending"
            ? ("order-created" as const)
            : event.toStatus === "ready"
              ? ("order-ready" as const)
              : null;
        if (emailTemplate) {
          await this.queues.sendNotification({
            userId: event.userId,
            title: "Письмо о заказе",
            body: `Шаблон ${emailTemplate} для заказа #${event.orderId}`,
            channels: ["email"],
            email: { template: emailTemplate, orderId: event.orderId },
          });
        }
        return;
      }

      // AttendanceMarked: уведомляем только тех, кто присутствовал
      // (баллы им придут отдельным PointsAwarded).
      if (event instanceof AttendanceMarked) {
        for (const entry of event.entries) {
          if (!entry.isPresent) continue;
          // Э7: диплинк на событие; дедуп — отметка идемпотентна (B-018),
          // повторной публикации не должно быть, но и дубли не копим.
          await this.notifications.create({
            userId: entry.userId,
            title: "Присутствие отмечено",
            message: `Ваше присутствие на «${event.eventTitle}» подтверждено. Баллы будут начислены автоматически.`,
            type: "info",
            linkType: "event",
            linkId: event.eventId,
            dedupeKey: `attendance:${event.eventId}:${entry.userId}`,
          });
        }
      }
    } catch (err) {
      // Изоляция: уведомление не должно ломать бизнес-флоу.
      this.logger.error(
        `NotificationHandler: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** Подписи статусов — 5-статусный ЖЦ (вопрос 5 аудита). */
  private statusLabel(status: string): string {
    const labels: Record<string, string> = {
      cart: "Корзина",
      pending: "Оформлен",
      preparing: "Готовится",
      ready: "Готов к выдаче",
      completed: "Получен",
      cancelled: "Отменён",
    };
    return labels[status] ?? status;
  }
}
