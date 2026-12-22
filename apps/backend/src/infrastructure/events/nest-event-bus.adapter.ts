import { Injectable } from "@nestjs/common";
import { EventBus } from "@nestjs/cqrs";
import { Inject } from "@nestjs/common";
import type { DomainEvent } from "../../domain/shared/domain-event";
import {
  EVENT_BUS_PORT,
  type IEventBusPort,
} from "../../application/ports/event-bus.port";

/**
 * NestEventBusAdapter — реализация IEventBusPort поверх @nestjs/cqrs
 * (B-024, диаграмма 2).
 *
 * Домен и use cases зависят только от IEventBusPort. Конкретная шина
 * (EventBus из @nestjs/cqrs) — деталь инфраструктуры. Обработчики
 * (LevelUpHandler, NotificationHandler, AuditLogHandler) подписываются
 * декларативно через @EventsHandler — DI гарантирует подписку.
 *
 * Изоляция сбоев: ошибки обработчиков @nestjs/cqrs направляет в
 * UnhandledExceptionBus (логируются), HTTP-флоу не падает —
 * «обработчик не падает вместе с основным flow» (дорожная карта).
 */
@Injectable()
export class NestEventBusAdapter implements IEventBusPort {
  constructor(private readonly eventBus: EventBus) {}

  async publish(event: DomainEvent): Promise<void> {
    // cqrs-eventbus: DomainEvent структурно совместим с IEvent (маркер).
    this.eventBus.publish(event as never);
  }

  async publishAll(events: DomainEvent[]): Promise<void> {
    for (const event of events) {
      await this.publish(event);
    }
  }
}

// Экспорт токена для DI-привязки (см. EventBusModule).
export { EVENT_BUS_PORT };
