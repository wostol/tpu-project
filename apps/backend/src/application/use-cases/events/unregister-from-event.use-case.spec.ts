/**
 * Unit-тесты UnregisterFromEventUseCase с необязательной причиной (Г-3
 * контракта «Мои мероприятия»): DELETE /events/:id/unregister принимает
 * тело { cancelReason } — причина доезжает до репозитория (трим + страховка
 * длины), без причины сохраняется служебная метка. Правило «за 2 часа до
 * начала» проверяет домен — здесь только проводка причины.
 */
import { UnregisterFromEventUseCase } from "./unregister-from-event.use-case";
import { NotFoundDomainError } from "../../../domain/shared/domain-error";
import { RedisCacheService } from "../../../infrastructure/cache/redis-cache.service";
import type { EventsRepositoryPort } from "../../ports/repository-tokens";
import type { RegistrationRow } from "../../ports/repositories/events.repository.port";

/** Событие через 3 часа — окно отмены (B-014: ≥ 2 часов) открыто. */
const now = Date.now();
const futureEvent = {
  id: 1,
  title: "Волейбол",
  description: "…",
  fullDescription: null,
  eventType: "competition",
  category: "Волейбол",
  sport: null,
  coverKey: null,
  status: "published",
  startDate: new Date(now + 3 * 60 * 60 * 1000),
  endDate: null,
  registrationDeadline: new Date(now + 60 * 60 * 1000),
  participantPoints: 20,
  fanPoints: 5,
  maxParticipants: null,
  duration: null,
  level: null,
  rules: null,
  equipment: null,
  address: null,
  location: "Кампус ТПУ",
  format: null,
  requirements: null,
  contactEmail: null,
  contactPhone: null,
  teamName: null,
  organizerId: null,
  tier: "inst",
  allowTeams: null,
  teamMinSize: null,
  teamMaxSize: null,
  maxTeams: null,
};

const activeReg: RegistrationRow = {
  id: 10,
  userId: "user-1",
  eventId: 1,
  registrationType: "participant",
  status: "registered",
  isCaptain: false,
  result: null,
  pointsAwarded: 0,
  hasNomination: false,
  isInUniversityTeam: false,
  registeredAt: new Date(now - 60 * 60 * 1000),
  cancelledAt: null,
  cancelReason: null,
};

const mkUseCase = () => {
  const cancelRegistration = jest.fn().mockResolvedValue(undefined);
  const findByIdWithRegistrations = jest.fn().mockResolvedValue({
    event: futureEvent,
    registrations: [activeReg],
  });
  const events = {
    cancelRegistration,
    findByIdWithRegistrations,
  } as unknown as EventsRepositoryPort;
  const cache = {
    delByPrefix: jest.fn().mockResolvedValue(undefined),
  } as unknown as RedisCacheService;
  return { useCase: new UnregisterFromEventUseCase(events, cache), cancelRegistration, cache };
};

describe("UnregisterFromEventUseCase (Г-3: причина отписки)", () => {
  it("пользовательская причина доезжает до репозитория с тримом", async () => {
    const { useCase, cancelRegistration } = mkUseCase();
    await useCase.execute("user-1", 1, "  Получилось расписание  ");
    expect(cancelRegistration).toHaveBeenCalledWith(
      "user-1",
      1,
      "Получилось расписание",
    );
  });

  it("без причины — служебная метка «Отменено пользователем»", async () => {
    const { useCase, cancelRegistration } = mkUseCase();
    await useCase.execute("user-1", 1);
    expect(cancelRegistration).toHaveBeenCalledWith(
      "user-1",
      1,
      "Отменено пользователем",
    );
  });

  it("пустая/пробельная причина эквивалентна отсутствию", async () => {
    const { useCase, cancelRegistration } = mkUseCase();
    await useCase.execute("user-1", 1, "   ");
    expect(cancelRegistration).toHaveBeenCalledWith(
      "user-1",
      1,
      "Отменено пользователем",
    );
  });

  it("длина страхуется на уровне use case (поверх DTO MaxLength)", async () => {
    const { useCase, cancelRegistration } = mkUseCase();
    await useCase.execute("user-1", 1, "а".repeat(300));
    const reason = cancelRegistration.mock.calls[0][2] as string;
    expect(reason).toHaveLength(200);
  });

  it("кеш афиши сбрасывается после отмены (I-001)", async () => {
    const { useCase, cache } = mkUseCase();
    await useCase.execute("user-1", 1, "Причина");
    expect(cache.delByPrefix).toHaveBeenCalledWith("http:GET:/api/events");
  });

  it("несуществующее событие — NotFoundDomainError", async () => {
    const events = {
      findByIdWithRegistrations: jest.fn().mockResolvedValue(null),
    } as unknown as EventsRepositoryPort;
    const cache = {} as unknown as RedisCacheService;
    const useCase = new UnregisterFromEventUseCase(events, cache);
    await expect(useCase.execute("user-1", 999)).rejects.toBeInstanceOf(
      NotFoundDomainError,
    );
  });
});
