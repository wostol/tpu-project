import { Inject, Injectable } from "@nestjs/common";
import {
  EVENTS_REPOSITORY,
  type EventsRepositoryPort,
} from "../../ports/repository-tokens";
import { EVENT_BUS_PORT, type IEventBusPort } from "../../ports/event-bus.port";
import { NotFoundDomainError } from "../../../domain/shared/domain-error";
import {
  EventAggregate,
  type RegistrationType,
} from "../../../domain/event/event.aggregate";
import { UserRegisteredForEvent } from "../../../domain/event/events/user-registered-for-event.event";

/**
 * RegisterForEventUseCase — «записаться на мероприятие» (B-027).
 *
 * Правила (B-013 лимит, B-015 капитан) проверяет EventAggregate —
 * use case только оркестрирует: загрузить → валидировать → сохранить →
 * опубликовать событие. Тестируется без HTTP (для будущего VK-бота/CLI).
 */
@Injectable()
export class RegisterForEventUseCase {
  constructor(
    @Inject(EVENTS_REPOSITORY) private readonly events: EventsRepositoryPort,
    @Inject(EVENT_BUS_PORT) private readonly bus: IEventBusPort,
  ) {}

  async execute(
    userId: string,
    eventId: number,
    registrationType: RegistrationType,
    isCaptain: boolean = false,
  ): Promise<{
    eventId: number;
    registrationType: string;
    isCaptain: boolean;
  }> {
    const found = await this.events.findByIdWithRegistrations(eventId);
    if (!found) {
      throw new NotFoundDomainError(`Мероприятие #${eventId} не найдено`);
    }

    const aggregate = new EventAggregate(found.event, found.registrations);
    // B-013 + B-015: все инварианты — в домене.
    aggregate.canRegister(userId, registrationType, isCaptain);

    await this.events.registerUser({
      userId,
      eventId,
      registrationType,
      isCaptain,
    });

    // B-024: side effects (уведомление) — через шину.
    await this.bus.publish(
      new UserRegisteredForEvent(
        userId,
        eventId,
        aggregate.title,
        registrationType,
        isCaptain,
      ),
    );

    return { eventId, registrationType, isCaptain };
  }
}
