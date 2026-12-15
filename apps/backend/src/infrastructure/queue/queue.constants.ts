/**
 * Имена очередей и контракты задач (I-002, ТЗ SR.01.01 / P.03.02).
 *
 * Три очереди из дорожной карты:
 *   notifications   — email/in-app уведомления (триггеры из NotificationHandler)
 *   exports         — генерация Excel/PDF отчётов (B-022) без блокировки HTTP
 *   scheduled-jobs  — cron-задачи: авто-завершение заказов (B-020),
 *                     напоминания за день до мероприятия
 */

export const QUEUE_NAMES = {
  NOTIFICATIONS: "notifications",
  EXPORTS: "exports",
  SCHEDULED_JOBS: "scheduled-jobs",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

/** Шаблоны писем о заказе (B-203, D22 — рендер email-templates.ts). */
export type OrderEmailTemplate =
  | "order-created" // «заказ оформлен» (pending после checkout)
  | "order-ready" // «готов к выдаче» (переход в ready)
  | "pickup-reminder"; // «напоминание о выдаче» (кнопка админа, D19)

/** Джоба отправки уведомления (notifications). */
export interface SendNotificationJob {
  /** UUID пользователя-получателя. */
  userId: string;
  title: string;
  body: string;
  /** Куда доставлять: in-app (БД), email или оба. */
  channels: Array<"in-app" | "email">;
  /** Идемпотентность: одинаковый key не отправляется дважды. */
  dedupeKey?: string;
  /**
   * Р4 (B-203): письмо по шаблону через SMTP ТПУ (MailService). Данные
   * заказа грузятся в момент отправки — джоба несёт только orderId.
   */
  email?: {
    template: OrderEmailTemplate;
    orderId: number;
  };
}

/** Джоба генерации отчёта (exports, B-022). */
export interface GenerateExportJob {
  /** Кто запросил (для записи в историю и уведомления о готовности). */
  requestedBy: string;
  /** Тип отчёта — пока физкультурные бонус-очки (ReportsService). */
  reportType: "phys-ed-bonus";
  /** Параметры запроса из ReportsController. */
  params: Record<string, string>;
}

/** Cron-задачи (scheduled-jobs). Повторяющиеся джобы BullMQ. */
export const SCHEDULED_JOBS = {
  /** B-020: picked_up → completed через 24 часа. */
  ORDERS_AUTO_COMPLETE: {
    id: "orders-auto-complete",
    cron: "*/10 * * * *", // раз в 10 минут
  },
  /** Напоминание за день до мероприятия (I-002 из дорожной карты). */
  EVENT_REMINDERS: {
    id: "event-reminders",
    cron: "0 9 * * *", // каждый день в 09:00
  },
} as const;

export type ScheduledJobId =
  (typeof SCHEDULED_JOBS)[keyof typeof SCHEDULED_JOBS]["id"];
