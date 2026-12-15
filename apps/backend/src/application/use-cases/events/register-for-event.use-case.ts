import { Inject, Injectable } from "@nestjs/common";
import {
  EVENTS_REPOSITORY,
  type EventsRepositoryPort,
} from "../../ports/repository-tokens";
import { EVENT_BUS_PORT, type IEventBusPort } from "../../ports/event-bus.port";
import {
  ConflictDomainError,
  NotFoundDomainError,
} from "../../../domain/shared/domain-error";
import {
  EventAggregate,
  type RegistrationType,
} from "../../../domain/event/event.aggregate";
import { UserRegisteredForEvent } from "../../../domain/event/events/user-registered-for-event.event";
import { RedisCacheService } from "../../../infrastructure/cache/redis-cache.service";

/**
 * RegisterForEventUseCase — «записаться на мероприятие» (B-027).
 *
 * Правила (B-013 лимит, B-015 капитан) проверяет EventAggregate —
 * use case только оркестрирует: загрузить → валидировать → сохранить →
 * опубликовать событие. Тестируется без HTTP (для будущего VK-бота/CLI).
 *
 * ЭТАП Р3 (логика записи, зеркало joinTeam): пользователь с АКТИВНОЙ
 * заявкой/членством в команде события НЕ записывается индивидуально —
 * одобренного капитана зарегистрирует команда (авто-регистрация),
 * заявку pending рассматривает капитан. Индивидуальная запись
 * остаётся для игроков БЕЗ команды: из них организаторы собирают
 * составы офлайн (не на сайте).
 */
@Injectable()
export class RegisterForEventUseCase {
  constructor(
    @Inject(EVENTS_REPOSITORY) private readonly events: EventsRepositoryPort,
    @Inject(EVENT_BUS_PORT) private readonly bus: IEventBusPort,
    private readonly cache: RedisCacheService,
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

    // Р3 (логика записи): член команды события не записывается индивидуально.
    const membership = await this.events.findActiveTeamMembership(
      userId,
      eventId,
    );
    if (membership) {
      const state =
        membership.status === "approved"
          ? "состав уже подтверждён — вы записаны вместе с командой"
          : "заявка рассматривается капитаном команды";
      throw new ConflictDomainError(
        `Вы уже ${membership.status === "approved" ? "состоите в" : "подали заявку в"} команду «${membership.teamName}» — ${state}. ` +
          "Индивидуальная запись нужна только игрокам без команды: из них организаторы собирают составы на месте.",
      );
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

    // I-001: сброс кеша афиши — количество мест/записей поменялось.
    await this.cache.delByPrefix("http:GET:/api/events").catch(() => undefined);

    return { eventId, registrationType, isCaptain };
  }
}
