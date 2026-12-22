import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import { ConflictDomainError } from "../../../../domain/shared/domain-error";
import type {
  EventsRepositoryPort,
  EventRow,
  RegistrationRow,
  MarkAttendanceData,
  RegisterData,
  TeamMembershipInfo,
} from "../../../../application/ports/repositories/events.repository.port";
import type {
  Event,
  EventRegistration,
  EventType,
  EventStatus,
  Sport,
} from "@prisma/client";

type EventWithDicts = Event & {
  eventType: EventType;
  status: EventStatus;
  sport: Sport | null;
};

/** Активные статусы регистрации (Э4: частичный индекс К1). */
const ACTIVE_STATUSES = ["registered", "attended"] as const;

/** Строка регистрации активна (registered|attended — частичный индекс К1). */
const isRowActive = (status: string): boolean =>
  status === "registered" || status === "attended";

/**
 * PrismaEventsRepository — реализация EventsRepositoryPort (B-025).
 * Маппит Prisma-модели в доменные строки. Работает и в транзакции UoW.
 *
 * ПОСЛЕ ЭТАПА 4 (новая БД):
 *   • составной уникальный ключ (userId, eventId) УДАЛЁН из Prisma-модели
 *     — все обращения к строке по АКТИВНОЙ паре через findFirst + статус
 *     (повторный вход D6: отменённая строка — история, не мешает);
 *   • Event.category/teamName УДАЛЕНЫ: category выводится из Sport.name
 *     (Э2, D21), teamName — выводимое поле командного контекста;
 *   • отмена = UPDATE статуса с cancelledAt/cancelReason (не DELETE);
 *   • К3 ИСПРАВЛЕН: нескольких капитанов на событии больше не блокируем —
 *     их столько, сколько команд (один на команду держит Team.captainId).
 */
@Injectable()
export class PrismaEventsRepository implements EventsRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  /** 3НФ: тип и статус — FK-справочники, всегда джойним для кодов. */
  private readonly includeDicts = {
    eventType: true,
    status: true,
    sport: true,
  } as const;

  /**
   * В3 (аудит, высокий дефект): SELECT ... FOR UPDATE внутри транзакции UoW.
   * Сериализует регистрации на одном событии: пока транзакция не
   * закоммитилась, конкурентная регистрация ждёт на локе и затем видит
   * уже учтённую строку → лимит участников не превышается.
   */
  async lockEventRow(eventId: number): Promise<void> {
    await this.db
      .$queryRaw`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`;
  }

  async findAll(): Promise<EventRow[]> {
    const events = await this.db.event.findMany({
      orderBy: { startDate: "asc" },
      include: this.includeDicts,
    });
    return events.map((e) => this.toRow(e));
  }

  async findById(id: number): Promise<EventRow | null> {
    const event = await this.db.event.findUnique({
      where: { id },
      include: this.includeDicts,
    });
    return event ? this.toRow(event) : null;
  }

  async findByIdWithRegistrations(
    id: number,
  ): Promise<{ event: EventRow; registrations: RegistrationRow[] } | null> {
    const event = await this.db.event.findUnique({
      where: { id },
      include: {
        registrations: { where: { status: { in: [...ACTIVE_STATUSES] } } },
        ...this.includeDicts,
      },
    });
    if (!event) return null;
    const { registrations, ...eventFields } = event;
    return {
      event: this.toRow(eventFields as EventWithDicts),
      registrations: registrations.map(this.toRegistration),
    };
  }

  async findRegisteredByUserId(userId: string): Promise<EventRow[]> {
    const registrations = await this.db.eventRegistration.findMany({
      where: { userId, status: { in: [...ACTIVE_STATUSES] } },
      include: { event: { include: this.includeDicts } },
      orderBy: { event: { startDate: "asc" } },
    });
    return registrations.map((r) => this.toRow(r.event));
  }

  /**
   * Г-1 (контракт «Мои мероприятия»): ВСЕ строки регистрации пользователя
   * (активные + отменённые) → ОДНА строка на событие. Активная строка
   * (registered|attended) приоритетнее отменённой; между отменёнными —
   * последняя (id больше — свежее: отмена — UPDATE строки, повторный вход
   * D6 создаёт новую, значит максимум id = последняя отмена). Отменённые
   * ОРГАНИЗАТОРОМ события включаются (состояние ④ ТЗ §4), черновики —
   * исключаются и фильтром БД, и страховкой в памяти.
   */
  async findRegisteredByUserIdWithHistory(
    userId: string,
  ): Promise<Array<{ event: EventRow; registration: RegistrationRow }>> {
    const registrations = await this.db.eventRegistration.findMany({
      where: {
        userId,
        status: { in: ["registered", "attended", "cancelled"] },
        event: { status: { code: { not: "draft" } } },
      },
      include: { event: { include: this.includeDicts } },
      // Свежие строки первыми: первая встреченная строка события —
      // кандидат (id desc), активная при встрече замещает отменённую.
      orderBy: { id: "desc" },
    });

    const picked = new Map<
      number,
      { event: EventWithDicts; registration: EventRegistration }
    >();
    for (const r of registrations) {
      // Страховка от черновиков (фильтр выше уже режет их в БД;
      // in-memory дубль держит контракт независимо от транзакционного чтения).
      if (r.event.status.code === "draft") continue;
      const prev = picked.get(r.eventId);
      if (!prev) {
        picked.set(r.eventId, { event: r.event, registration: r });
        continue;
      }
      // Активная строка бьёт отменённую независимо от свежести.
      if (!isRowActive(prev.registration.status) && isRowActive(r.status)) {
        picked.set(r.eventId, { event: r.event, registration: r });
      }
    }

    return [...picked.values()]
      .sort(
        (a, b) =>
          a.event.startDate.getTime() - b.event.startDate.getTime() ||
          a.event.id - b.event.id,
      )
      .map(({ event, registration }) => ({
        event: this.toRow(event),
        registration: this.toRegistration(registration),
      }));
  }

  async findRegistration(
    userId: string,
    eventId: number,
  ): Promise<RegistrationRow | null> {
    // Э4 (К1): активная пара; отменённая строка «не найдена».
    const reg = await this.db.eventRegistration.findFirst({
      where: { userId, eventId, status: { in: [...ACTIVE_STATUSES] } },
      orderBy: { id: "desc" },
    });
    return reg ? this.toRegistration(reg) : null;
  }

  async findRegisteredEventIds(userId: string): Promise<Set<number>> {
    const registrations = await this.db.eventRegistration.findMany({
      where: { userId, status: { in: [...ACTIVE_STATUSES] } },
      select: { eventId: true },
    });
    return new Set(registrations.map((r) => r.eventId));
  }

  async findActiveTeamNamesByUser(
    userId: string,
  ): Promise<Map<number, string>> {
    const memberships = await this.db.teamMember.findMany({
      where: { userId, status: { in: ["pending", "approved"] } },
      select: {
        status: true,
        eventId: true,
        team: { select: { name: true } },
      },
      // approved раньше pending — «вышел из pending и вступил approved»
      // отдаёт актуальную команду.
      orderBy: { status: "desc" },
    });
    const map = new Map<number, string>();
    for (const m of memberships) {
      if (!map.has(m.eventId)) {
        map.set(m.eventId, m.team.name);
      }
    }
    return map;
  }

  async findActiveTeamMembership(
    userId: string,
    eventId: number,
  ): Promise<TeamMembershipInfo | null> {
    const m = await this.db.teamMember.findFirst({
      where: {
        userId,
        eventId,
        status: { in: ["pending", "approved"] },
      },
      // approved раньше pending (актуальное членство приоритетнее заявки).
      orderBy: { status: "desc" },
      include: { team: { select: { name: true, captainId: true } } },
    });
    return m
      ? {
          teamId: m.teamId,
          teamName: m.team.name,
          status: m.status as "pending" | "approved",
          isCaptain: m.team.captainId === userId,
        }
      : null;
  }

  async findActiveTeamMembershipsByUser(
    userId: string,
  ): Promise<Map<number, TeamMembershipInfo>> {
    const memberships = await this.db.teamMember.findMany({
      where: { userId, status: { in: ["pending", "approved"] } },
      orderBy: { status: "desc" },
      include: { team: { select: { name: true, captainId: true } } },
    });
    const map = new Map<number, TeamMembershipInfo>();
    for (const m of memberships) {
      if (!map.has(m.eventId)) {
        map.set(m.eventId, {
          teamId: m.teamId,
          teamName: m.team.name,
          status: m.status as "pending" | "approved",
          isCaptain: m.team.captainId === userId,
        });
      }
    }
    return map;
  }

  async registerUser(data: RegisterData): Promise<RegistrationRow> {
    try {
      const reg = await this.db.eventRegistration.create({
        data: {
          userId: data.userId,
          eventId: data.eventId,
          registrationType: data.registrationType,
          isCaptain: data.isCaptain,
        },
      });
      return this.toRegistration(reg);
    } catch (err) {
      // Гонка двух запросов на одну активную пару (или дубль капитана
      // той же команды) — индекс К1 держит инвариант.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        throw new ConflictDomainError("Уже зарегистрированы");
      }
      throw err;
    }
  }

  async cancelRegistration(
    userId: string,
    eventId: number,
    reason: string,
  ): Promise<void> {
    // Э4 (К1): отмена — UPDATE активной строки; строка остаётся историей
    // (D6: повторный вход создаст новую).
    await this.db.eventRegistration.updateMany({
      where: { userId, eventId, status: { in: [...ACTIVE_STATUSES] } },
      data: {
        status: "cancelled",
        cancelledAt: new Date(),
        cancelReason: reason,
      },
    });
  }

  async countParticipants(eventId: number): Promise<number> {
    return this.db.eventRegistration.count({
      where: {
        eventId,
        registrationType: "participant",
        status: { in: [...ACTIVE_STATUSES] },
      },
    });
  }

  async countFans(eventId: number): Promise<number> {
    return this.db.eventRegistration.count({
      where: {
        eventId,
        registrationType: "fan",
        status: { in: [...ACTIVE_STATUSES] },
      },
    });
  }

  async countCaptains(eventId: number): Promise<number> {
    return this.db.eventRegistration.count({
      where: {
        eventId,
        isCaptain: true,
        registrationType: "participant",
        status: { in: [...ACTIVE_STATUSES] },
      },
    });
  }

  async markAttended(data: MarkAttendanceData): Promise<void> {
    // Э4: обновляем АКТИВНУЮ строку (по паре, не по композитному ключу).
    const reg = await this.db.eventRegistration.findFirst({
      where: {
        userId: data.userId,
        eventId: data.eventId,
        status: { in: [...ACTIVE_STATUSES] },
      },
      orderBy: { id: "desc" },
    });
    if (!reg) {
      throw new ConflictDomainError(
        `Нет активной регистрации ${data.userId} на событии #${data.eventId}`,
      );
    }
    await this.db.eventRegistration.update({
      where: { id: reg.id },
      data: {
        status: "attended",
        result: data.result,
        isCaptain: data.isCaptain,
        hasNomination: data.hasNomination,
        isInUniversityTeam: data.isInUniversityTeam,
      },
    });
  }

  async setPointsAwarded(
    userId: string,
    eventId: number,
    points: number,
  ): Promise<void> {
    await this.db.eventRegistration.updateMany({
      where: { userId, eventId, status: { in: [...ACTIVE_STATUSES] } },
      data: { pointsAwarded: points },
    });
  }

  async updateTier(eventId: number, tier: string): Promise<void> {
    const result = await this.db.event.updateMany({
      where: { id: eventId },
      data: { tier },
    });
    if (result.count === 0) {
      throw new Error(`Мероприятие #${eventId} не найдено`);
    }
  }

  private toRow(event: EventWithDicts): EventRow {
    return {
      id: event.id,
      title: event.title,
      description: event.description,
      fullDescription: event.fullDescription,
      eventType: event.eventType.code,
      // Э2 (D21): категория-отображение — вид спорта; учебным — null.
      category: event.sport?.name ?? null,
      // Р3 (F-130): вид спорта целиком — фолбэк-обложка (icon/color, D2)
      // и наследование состава команды на фронте.
      sport: event.sport
        ? {
            id: event.sport.id,
            code: event.sport.code,
            name: event.sport.name,
            isTeam: event.sport.isTeam,
            teamMinSize: event.sport.teamMinSize,
            teamMaxSize: event.sport.teamMaxSize,
            icon: event.sport.icon,
            color: event.sport.color,
          }
        : null,
      coverKey: event.coverKey,
      status: event.status.code,
      startDate: event.startDate,
      endDate: event.endDate,
      registrationDeadline: event.registrationDeadline,
      participantPoints: event.participantPoints,
      fanPoints: event.fanPoints,
      maxParticipants: event.maxParticipants,
      // Вопрос 1 аудита: price удалён из схемы (участие бесплатное).
      duration: event.duration,
      level: event.level,
      rules: event.rules,
      equipment: event.equipment,
      address: event.address,
      location: event.location,
      format: event.format,
      requirements: event.requirements,
      contactEmail: event.contactEmail,
      contactPhone: event.contactPhone,
      // Колонка Event.teamName удалена (команды — сущности, Э2):
      // в общем каталоге null, «мои мероприятия» обогащают значением
      // из Team (see findActiveTeamNamesByUser).
      teamName: null,
      organizerId: event.organizerId,
      tier: event.tier,
      // Э2 (§3.2): эффективная конфигурация команд (переопределение
      // на событии; null = унаследовать от вида спорта).
      allowTeams: event.allowTeams,
      teamMinSize: event.teamMinSize,
      teamMaxSize: event.teamMaxSize,
      maxTeams: event.maxTeams,
    };
  }

  private toRegistration(reg: EventRegistration): RegistrationRow {
    return {
      id: reg.id,
      userId: reg.userId,
      eventId: reg.eventId,
      registrationType: reg.registrationType,
      status: reg.status,
      isCaptain: reg.isCaptain,
      result: reg.result,
      pointsAwarded: reg.pointsAwarded,
      hasNomination: reg.hasNomination,
      isInUniversityTeam: reg.isInUniversityTeam,
      registeredAt: reg.registeredAt,
      cancelledAt: reg.cancelledAt,
      cancelReason: reg.cancelReason,
    };
  }
}
