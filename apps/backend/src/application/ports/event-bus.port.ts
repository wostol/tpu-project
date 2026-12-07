import type { DomainEvent } from "../../domain/shared/domain-event";

/**
 * IEventBusPort — порт шины доменных событий (B-024).
 *
 * Use cases зависят от этого интерфейса, а не от @nestjs/cqrs.
 * Инфраструктура (nest-event-bus.adapter.ts) реализует его поверх
 * EventBus из @nestjs/cqrs. Если завтра шина сменит реализацию —
 * меняется только адаптер.
 */
export interface IEventBusPort {
  publish(event: DomainEvent): Promise<void>;
  publishAll(events: DomainEvent[]): Promise<void>;
}

export const EVENT_BUS_PORT = "EVENT_BUS_PORT";
