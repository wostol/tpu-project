import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  ORDERS_REPOSITORY,
  type OrdersRepositoryPort,
} from "../../ports/repository-tokens";
import { NotFoundDomainError, ConflictDomainError } from "../../../domain/shared/domain-error";
import { PrismaService } from "../../../infrastructure/persistence/prisma/prisma.service";
import { QueueService } from "../../../infrastructure/queue/queue.service";

/**
 * SendPickupReminderUseCase — «напоминание о выдаче» (D19, B-203).
 *
 * D19: НИКАКИХ cron-автоотмен — напоминание о неполученном заказе шлёт
 * АДМИН одним действием: письмо по шаблону «напоминание о выдаче» (SMTP
 * ТПУ, D22) + фиксация факта (pickupReminderCount+1, pickupReminderSentAt,
 * запись в AuditLog — @Audit на эндпоинте).
 *
 * Кандидат — заказ в статусе ready: только такой «ждёт выдачи».
 * Возврат баллов — отдельное действие (refund, D20).
 */
@Injectable()
export class SendPickupReminderUseCase {
  private readonly logger = new Logger(SendPickupReminderUseCase.name);

  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepositoryPort,
    private readonly prisma: PrismaService,
    private readonly queues: QueueService,
  ) {}

  async execute(
    orderId: number,
    adminId: string,
  ): Promise<{
    orderId: number;
    number: string | null;
    pickupReminderCount: number;
    pickupReminderSentAt: Date;
  }> {
    const order = await this.orders.findById(orderId);
    if (!order) throw new NotFoundDomainError(`Заказ #${orderId} не найден`);
    if (order.status !== "ready") {
      throw new ConflictDomainError(
        "Напомнить можно только о заказе, готовом к выдаче",
      );
    }
    this.logActor(adminId, orderId);

    // Факт напоминания (D19): счётчик + время.
    const updated = await this.prisma.order.update({
      where: { id: orderId },
      data: {
        pickupReminderCount: { increment: 1 },
        pickupReminderSentAt: new Date(),
      },
      select: {
        id: true,
        number: true,
        pickupReminderCount: true,
        pickupReminderSentAt: true,
      },
    });

    // Письмо по шаблону (B-203): через очередь (Redis) или инлайн (dev).
    // Сбой доставки не откатывает счётчик — факт «напоминали» уже зафиксирован.
    await this.queues.sendNotification({
      userId: order.userId,
      title: "Письмо о заказе",
      body: `Шаблон pickup-reminder для заказа #${orderId}`,
      channels: ["email"],
      email: { template: "pickup-reminder", orderId },
    });

    return {
      orderId: updated.id,
      number: updated.number,
      pickupReminderCount: updated.pickupReminderCount,
      pickupReminderSentAt: updated.pickupReminderSentAt ?? new Date(),
    };
  }

  /** Кто напомнил — в лог приложения (действие админа также в AuditLog). */
  private logActor(adminId: string, orderId: number): void {
    this.logger.log(`Напоминание о выдаче: заказ #${orderId}, админ ${adminId}`);
  }
}
