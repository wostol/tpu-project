import { Inject, Injectable } from "@nestjs/common";
import {
  EVENTS_REPOSITORY,
  type EventsRepositoryPort,
} from "../../ports/repository-tokens";
import { NotFoundDomainError } from "../../../domain/shared/domain-error";
import { EventAggregate } from "../../../domain/event/event.aggregate";
import { RedisCacheService } from "../../../infrastructure/cache/redis-cache.service";

/**
 * UnregisterFromEventUseCase — «отменить запись» (B-014, B-027).
 *
 * ТЗ V.01.01: отмена возможна не позднее чем за 2 часа до начала.
 * Правило проверяет EventAggregate (домен), use case оркестрирует.
 *
 * ПОСЛЕ ЭТАПА 4 (К1, D6): отмена — UPDATE активной строки
 * (status='cancelled', cancelledAt, cancelReason), НЕ удаление:
 * строка остаётся историей, повторный вход создаёт новую. Это замена
 * прежнего EventRegistration.delete(...), который молча терял историю.
 */
@Injectable()
export class UnregisterFromEventUseCase {
  constructor(
    @Inject(EVENTS_REPOSITORY) private readonly events: EventsRepositoryPort,
    private readonly cache: RedisCacheService,
  ) {}

  async execute(userId: string, eventId: number): Promise<void> {
    const found = await this.events.findByIdWithRegistrations(eventId);
    if (!found) {
      throw new NotFoundDomainError(`Мероприятие #${eventId} не найдено`);
    }

    const aggregate = new EventAggregate(found.event, found.registrations);
    // B-014: «не позднее чем за 2 часа до начала» — в домене.
    aggregate.assertCanUnregister(userId);

    // Э4 (К1): отмена с моментом и причиной — строка остаётся историей.
    await this.events.cancelRegistration(
      userId,
      eventId,
      "Отменено пользователем",
    );

    // I-001: сброс кеша афиши — место освободилось.
    await this.cache.delByPrefix("http:GET:/api/events").catch(() => undefined);
  }
}
