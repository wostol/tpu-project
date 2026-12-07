import { Inject, Injectable, Logger } from "@nestjs/common";
import { IEventHandler, EventsHandler } from "@nestjs/cqrs";
import {
  AUDIT_LOG_REPOSITORY,
  type AuditLogRepositoryPort,
} from "../ports/repository-tokens";
import { PointsAwarded } from "../../domain/user/events/points-awarded.event";
import { LevelUp } from "../../domain/user/events/level-up.event";
import { AttendanceMarked } from "../../domain/event/events/attendance-marked.event";
import { OrderStatusChanged } from "../../domain/order/events/order-status-changed.event";

/**
 * AuditLogHandler — журнал аудита на доменные события (B-024, B-030).
 *
 * Диаграмма 2: [AuditLogHandler] → пишет в журнал. ТЗ A.02.01:
 * действия администратора фиксируются (кто отметил присутствие, кто
 * перевёл заказ и т.д.).
 *
 * Изолирован: ошибка записи аудита не ломает бизнес-флоу.
 */
@EventsHandler(PointsAwarded, LevelUp, AttendanceMarked, OrderStatusChanged)
@Injectable()
export class AuditLogHandler implements IEventHandler<
  PointsAwarded | LevelUp | AttendanceMarked | OrderStatusChanged
> {
  private readonly logger = new Logger(AuditLogHandler.name);

  constructor(
    @Inject(AUDIT_LOG_REPOSITORY)
    private readonly auditLog: AuditLogRepositoryPort,
  ) {}

  async handle(
    event: PointsAwarded | LevelUp | AttendanceMarked | OrderStatusChanged,
  ): Promise<void> {
    try {
      if (event instanceof AttendanceMarked) {
        await this.auditLog.create({
          userId: event.markedBy,
          action: "mark-attendance",
          entity: "EventRegistration",
          entityId: String(event.eventId),
          payload: {
            eventId: event.eventId,
            eventTitle: event.eventTitle,
            entries: event.entries.map((e) => ({
              userId: e.userId,
              isPresent: e.isPresent,
              result: e.result ?? null,
            })),
          },
        });
        return;
      }

      if (event instanceof PointsAwarded) {
        await this.auditLog.create({
          userId: null, // системное начисление, инициатор — в AttendanceMarked
          action: "award-points",
          entity: "User",
          entityId: event.userId,
          payload: {
            points: event.points,
            reason: event.reason,
            newLifetimeBalance: event.newLifetimeBalance,
          },
        });
        return;
      }

      if (event instanceof LevelUp) {
        await this.auditLog.create({
          userId: event.userId,
          action: "level-up",
          entity: "User",
          entityId: event.userId,
          payload: {
            fromLevelId: event.fromLevelId,
            toLevelId: event.toLevelId,
            toLevelName: event.toLevelName,
            prizes: event.prizes,
          },
        });
        return;
      }

      if (event instanceof OrderStatusChanged) {
        await this.auditLog.create({
          userId: event.userId,
          action: "order-status-change",
          entity: "Order",
          entityId: String(event.orderId),
          payload: {
            fromStatus: event.fromStatus,
            toStatus: event.toStatus,
          },
        });
      }
    } catch (err) {
      this.logger.error(
        `AuditLogHandler: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
