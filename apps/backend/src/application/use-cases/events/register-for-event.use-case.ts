import { Inject, Injectable } from "@nestjs/common";
import {
  UNIT_OF_WORK,
  type UnitOfWorkPort,
} from "../../ports/unit-of-work.port";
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
 * В3 (аудит, высокий дефект): вся запись выполняется В ОДНОЙ транзакции
 * UoW с SELECT ... FOR UPDATE по строке события. Раньше было
 * «check-then-act» без транзакции: параллельные регистрации читали
 * одинаковый счётчик и ОБЕ проходили лимит maxParticipants. Теперь
 * конкурентная регистрация ждёт лока, коммитится после первой и видит
 * учтённую строку — лимит не превышается.
 *
 * Р3 (логика записи, зеркало joinTeam): пользователь с АКТИВНОЙ
 * заявкой/членством в команде события НЕ записывается индивидуально —
 * одобренного капитана зарегистрирует команда (авто-регистрация),
 * заявку pending рассматривает капитан. Индивидуальная запись
 * остаётся для игроков БЕЗ команды: из них организаторы собирают
 * составы офлайн (не на сайте).
 */
@Injectable()
export class RegisterForEventUseCase {
  constructor(
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWorkPort,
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
    const outcome = await this.uow.run(async (repos) => {
      // В3: лок строки события СНАЧАЛА — сериализация регистраций.
      await repos.events.lockEventRow(eventId);

      const found = await repos.events.findByIdWithRegistrations(eventId);
      if (!found) {
        throw new NotFoundDomainError(`Мероприятие #${eventId} не найдено`);
      }

      // Р3 (логика записи): член команды события не записывается индивидуально.
      const membership = await repos.events.findActiveTeamMembership(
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
      // B-013 + B-015: все инварианты (лимит, дедлайн, повторный вход) — в домене.
      aggregate.canRegister(userId, registrationType, isCaptain);

      await repos.events.registerUser({
        userId,
        eventId,
        registrationType,
        isCaptain,
      });

      return { eventId, registrationType, isCaptain, title: aggregate.title };
    });

    // Побочные эффекты — только после успешного коммита (B-024).
    await this.bus.publish(
      new UserRegisteredForEvent(
        userId,
        eventId,
        outcome.title,
        registrationType,
        isCaptain,
      ),
    );

    // I-001: сброс кеша афиши — количество мест/записей поменялось.
    await this.cache.delByPrefix("http:GET:/api/events").catch(() => undefined);

    return {
      eventId: outcome.eventId,
      registrationType: outcome.registrationType,
      isCaptain: outcome.isCaptain,
    };
  }
}
