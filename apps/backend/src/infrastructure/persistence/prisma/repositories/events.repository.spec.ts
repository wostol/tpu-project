/**
 * Unit-тесты findRegisteredByUserIdWithHistory (Г-1 контракта
 * «Мои мероприятия»): одна строка на событие — активная (registered|
 * attended) приоритетнее отменённой; между отменёнными — последняя
 * (id больше — свежее). Отменённые организатором события включаются,
 * черновики — нет.
 *
 * Prisma не нужен: db заглушен, метод получает Prisma-строку-как-есть.
 */
import { PrismaEventsRepository } from "./events.repository";
import type { PrismaClientOrTx } from "../prisma.service";

/** Минимальное событие, достаточное toRow (справочники вложены как include). */
const mkEvent = (id: number, startDate: string, status = "published") => ({
  id,
  title: `Событие ${id}`,
  description: "…",
  fullDescription: null,
  eventTypeId: 1,
  eventType: { id: 1, code: "competition", name: "Соревнование" },
  sportId: null,
  sport: null,
  coverKey: null,
  statusId: 2,
  status: { id: 2, code: status, name: status, sortOrder: 0 },
  startDate: new Date(startDate),
  endDate: null,
  registrationDeadline: new Date(`${startDate}T10:00:00.000Z`),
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
  organizerId: null,
  tier: "inst",
  allowTeams: null,
  teamMinSize: null,
  teamMaxSize: null,
  maxTeams: null,
});

/** Prisma-строка EventRegistration (+ вложенное событие). */
const mkReg = (
  id: number,
  eventId: number,
  status: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  userId: "user-1",
  eventId,
  registrationType: "participant",
  status,
  isCaptain: false,
  result: null,
  pointsAwarded: 0,
  hasNomination: false,
  isInUniversityTeam: false,
  registeredAt: new Date(Date.UTC(2025, 0, 1, 12)),
  cancelledAt:
    status === "cancelled" ? new Date(Date.UTC(2025, 0, 2, 12)) : null,
  cancelReason: status === "cancelled" ? "Отменено пользователем" : null,
  ...extra,
});

/** db-заглушка: репозиторий зовёт ТОЛЬКО eventRegistration.findMany. */
const repoWithRows = (rows: unknown[]) => {
  const db = {
    eventRegistration: { findMany: jest.fn().mockResolvedValue(rows) },
  } as unknown as PrismaClientOrTx;
  return new PrismaEventsRepository(db);
};

describe("PrismaEventsRepository.findRegisteredByUserIdWithHistory (Г-1)", () => {
  it("активная строка приоритетнее отменённой на том же событии", async () => {
    // D6: отменился (строка 3 стала cancelled), записался снова (строка 7).
    // Пришло в порядке id desc — как orderBy реального запроса.
    const repo = repoWithRows([
      { ...mkReg(7, 1, "registered"), event: mkEvent(1, "2026-03-01") },
      { ...mkReg(3, 1, "cancelled"), event: mkEvent(1, "2026-03-01") },
    ]);
    const rows = await repo.findRegisteredByUserIdWithHistory("user-1");
    expect(rows).toHaveLength(1);
    expect(rows[0].registration.id).toBe(7);
    expect(rows[0].registration.status).toBe("registered");
  });

  it("без активной — ПОСЛЕДНЯЯ отменённая (id больше — свежее)", async () => {
    // Записался (2), отменился (2→cancelled), снова записался (5) и снова
    // отменился (5→cancelled): показываем последнюю отмену.
    const repo = repoWithRows([
      { ...mkReg(5, 1, "cancelled"), event: mkEvent(1, "2026-03-01") },
      { ...mkReg(2, 1, "cancelled"), event: mkEvent(1, "2026-03-01") },
    ]);
    const rows = await repo.findRegisteredByUserIdWithHistory("user-1");
    expect(rows).toHaveLength(1);
    expect(rows[0].registration.id).toBe(5);
    expect(rows[0].registration.cancelledAt).toBeInstanceOf(Date);
    expect(rows[0].registration.cancelReason).toBe("Отменено пользователем");
  });

  it("черновики (draft) не отдаются — даже с активной строкой", async () => {
    const repo = repoWithRows([
      {
        ...mkReg(9, 1, "registered"),
        event: mkEvent(1, "2026-03-01", "draft"),
      },
    ]);
    const rows = await repo.findRegisteredByUserIdWithHistory("user-1");
    expect(rows).toHaveLength(0);
  });

  it("отменённое организатором событие включается (состояние ④ ТЗ §4)", async () => {
    const repo = repoWithRows([
      {
        ...mkReg(4, 1, "registered"),
        event: mkEvent(1, "2026-03-01", "cancelled"),
      },
    ]);
    const rows = await repo.findRegisteredByUserIdWithHistory("user-1");
    expect(rows).toHaveLength(1);
    expect(rows[0].event.status).toBe("cancelled");
  });

  it("«квитанция» attended доезжает целиком (Г-2): результат, баллы, флаги", async () => {
    const repo = repoWithRows([
      {
        ...mkReg(11, 1, "attended", {
          result: "winner",
          pointsAwarded: 65,
          hasNomination: true,
          isInUniversityTeam: true,
          isCaptain: true,
        }),
        event: mkEvent(1, "2026-03-01"),
      },
    ]);
    const rows = await repo.findRegisteredByUserIdWithHistory("user-1");
    expect(rows[0].registration).toMatchObject({
      status: "attended",
      result: "winner",
      pointsAwarded: 65,
      hasNomination: true,
      isInUniversityTeam: true,
      isCaptain: true,
    });
  });

  it("порядок — по startDate события (возрастание), строка на событие одна", async () => {
    const repo = repoWithRows([
      { ...mkReg(21, 3, "registered"), event: mkEvent(3, "2026-05-01") },
      { ...mkReg(22, 2, "cancelled"), event: mkEvent(2, "2026-04-01") },
      { ...mkReg(23, 1, "attended"), event: mkEvent(1, "2026-03-01") },
    ]);
    const rows = await repo.findRegisteredByUserIdWithHistory("user-1");
    expect(rows.map((r) => r.event.id)).toEqual([1, 2, 3]);
  });

  it("фильтр where нацелен на строки всех трёх статусов без черновиков", async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const db = {
      eventRegistration: { findMany },
    } as unknown as PrismaClientOrTx;
    const repo = new PrismaEventsRepository(db);
    await repo.findRegisteredByUserIdWithHistory("user-1");
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          userId: "user-1",
          status: { in: ["registered", "attended", "cancelled"] },
        }),
      }),
    );
  });
});
