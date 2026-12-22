/**
 * Unit-тесты EventsQueryService.getMyEvents — контракт «Мои мероприятия»
 * после закрытия гэпов Г-1/Г-2/Г-4:
 *   • строка истории (активная ИЛИ последняя отменённая) приходит из
 *     репозитория НАПРЯМУЮ — findRegistration (N+1) не вызывается;
 *   • userRegistration несёт полную «квитанцию» (result, pointsAwarded,
 *     hasNomination, isInUniversityTeam) и следы отмены (cancelledAt,
 *     cancelReason);
 *   • isRegistered/registrationType отражают только АКТИВНУЮ строку —
 *     афишная семантика не затронута;
 *   • season { code, label } приходит в ответе (правило semester.ts).
 */
import { EventsQueryService } from "./events-query.service";
import type {
  EventRow,
  RegistrationRow,
  TeamMembershipInfo,
} from "../../application/ports/repositories/events.repository.port";

const baseEvent: EventRow = {
  id: 1,
  title: "Волейбол «Осенний кубок»",
  description: "…",
  fullDescription: null,
  eventType: "competition",
  category: "Волейбол",
  sport: {
    id: 3,
    code: "volleyball",
    name: "Волейбол",
    isTeam: true,
    teamMinSize: 6,
    teamMaxSize: 10,
    icon: "Volleyball",
    color: "#2563EB",
  },
  coverKey: null,
  status: "published",
  startDate: new Date(Date.UTC(2025, 8, 20)),
  endDate: null,
  registrationDeadline: new Date(Date.UTC(2025, 8, 18)),
  participantPoints: 30,
  fanPoints: 10,
  maxParticipants: 64,
  duration: "3 часа",
  level: "Средний",
  rules: null,
  equipment: null,
  address: "ул. Усова, 4",
  location: "СК «Политехник»",
  format: null,
  requirements: null,
  contactEmail: "sport@tpu.ru",
  contactPhone: null,
  teamName: null,
  organizerId: null,
  tier: "inst",
  allowTeams: null,
  teamMinSize: null,
  teamMaxSize: null,
  maxTeams: 8,
};

const mkReg = (patch: Partial<RegistrationRow>): RegistrationRow => ({
  id: 10,
  userId: "user-1",
  eventId: 1,
  registrationType: "participant",
  status: "attended",
  isCaptain: true,
  result: null,
  pointsAwarded: 0,
  hasNomination: false,
  isInUniversityTeam: false,
  registeredAt: new Date(Date.UTC(2025, 8, 10)),
  cancelledAt: null,
  cancelReason: null,
  ...patch,
});

/** Заглушка портов: репозиторий + хранилище. */
const mkService = (
  history: Array<{ event: EventRow; registration: RegistrationRow }>,
  myTeams = new Map<number, TeamMembershipInfo>(),
  teamNames = new Map<number, string>(),
) => {
  const findRegistration = jest.fn().mockResolvedValue(null);
  const events = {
    findRegisteredByUserIdWithHistory: jest.fn().mockResolvedValue(history),
    findActiveTeamNamesByUser: jest.fn().mockResolvedValue(teamNames),
    findActiveTeamMembershipsByUser: jest.fn().mockResolvedValue(myTeams),
    findRegistration,
  };
  const storage = {
    publicUrlOf: (k: string | null) => (k ? `/files/${k}` : null),
  };
  const service = new EventsQueryService(events as never, storage as never);
  return { service, findRegistration };
};

describe("EventsQueryService.getMyEvents (Г-1/Г-2/Г-4 закрыты)", () => {
  it("attended: полная «квитанция» + сезон, без N+1 findRegistration", async () => {
    const { service, findRegistration } = mkService([
      {
        event: baseEvent,
        registration: mkReg({
          result: "winner",
          pointsAwarded: 65,
          hasNomination: true,
          isInUniversityTeam: true,
        }),
      },
    ]);
    const rows = await service.getMyEvents("user-1");
    expect(rows).toHaveLength(1);
    const dto = rows[0];
    expect(dto.isRegistered).toBe(true);
    expect(dto.userRegistration).toMatchObject({
      id: 10,
      role: "participant",
      status: "attended",
      isCaptain: true,
      result: "winner",
      pointsAwarded: 65,
      hasNomination: true,
      isInUniversityTeam: true,
      registeredAt: new Date(Date.UTC(2025, 8, 10)).toISOString(),
      cancelledAt: null,
      cancelReason: null,
    });
    expect(dto.season).toEqual({
      code: "autumn_2025",
      label: "Осенний семестр 2025/26",
    });
    expect(findRegistration).not.toHaveBeenCalled();
  });

  it("cancelled: история отдаётся, афишная семантика (isRegistered) чиста", async () => {
    const { service } = mkService([
      {
        event: { ...baseEvent, status: "published" },
        registration: mkReg({
          id: 7,
          status: "cancelled",
          isCaptain: false,
          cancelledAt: new Date(Date.UTC(2025, 8, 12)),
          cancelReason: "Травма",
        }),
      },
    ]);
    const [dto] = await service.getMyEvents("user-1");
    expect(dto.isRegistered).toBe(false);
    expect(dto.registrationType).toBeNull();
    expect(dto.userRegistration).toMatchObject({
      id: 7,
      status: "cancelled",
      cancelledAt: new Date(Date.UTC(2025, 8, 12)).toISOString(),
      cancelReason: "Травма",
    });
    // Г-4: сезон есть и для строк истории.
    expect(dto.season.code).toBe("autumn_2025");
  });

  it("весеннее событие — весенний сезон код в точности как у фронта-зеркала", async () => {
    const { service } = mkService([
      {
        event: {
          ...baseEvent,
          startDate: new Date(Date.UTC(2026, 2, 15)),
        },
        registration: mkReg({ status: "registered" }),
      },
    ]);
    const [dto] = await service.getMyEvents("user-1");
    expect(dto.season).toEqual({
      code: "spring_2026",
      label: "Весенний семестр 2026",
    });
  });

  it("myTeam и teamName обогащают ответ (без изменения контрактных полей)", async () => {
    const { service } = mkService(
      [{ event: baseEvent, registration: mkReg({ status: "registered" }) }],
      new Map<number, TeamMembershipInfo>([
        [
          1,
          {
            teamId: 5,
            teamName: "Львы-1",
            status: "approved",
            isCaptain: false,
          },
        ],
      ]),
      new Map<number, string>([[1, "Львы-1"]]),
    );
    const [dto] = await service.getMyEvents("user-1");
    expect(dto.teamName).toBe("Львы-1");
    expect(dto.myTeam).toEqual({
      id: 5,
      name: "Львы-1",
      status: "approved",
      isCaptain: false,
    });
  });
});
