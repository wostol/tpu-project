import { Inject, Injectable } from "@nestjs/common";
import {
  EVENTS_REPOSITORY,
  type EventsRepositoryPort,
} from "../../ports/repository-tokens";
import { NotFoundDomainError } from "../../../domain/shared/domain-error";
import { EventAggregate } from "../../../domain/event/event.aggregate";

/**
 * UnregisterFromEventUseCase — «отменить запись» (B-014, B-027).
 *
 * ТЗ V.01.01: отмена возможна не позднее чем за 2 часа до начала.
 * Правило проверяет EventAggregate (домен), use case оркестрирует.
 */
@Injectable()
export class UnregisterFromEventUseCase {
  constructor(
    @Inject(EVENTS_REPOSITORY) private readonly events: EventsRepositoryPort,
  ) {}

  async execute(userId: string, eventId: number): Promise<void> {
    const found = await this.events.findByIdWithRegistrations(eventId);
    if (!found) {
      throw new NotFoundDomainError(`Мероприятие #${eventId} не найдено`);
    }

    const aggregate = new EventAggregate(found.event, found.registrations);
    // B-014: «не позднее чем за 2 часа до начала» — в домене.
    aggregate.assertCanUnregister(userId);

    await this.events.unregisterUser(userId, eventId);
  }
}
