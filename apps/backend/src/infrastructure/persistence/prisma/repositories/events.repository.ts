import { Inject, Injectable } from "@nestjs/common";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import type {
  EventsRepositoryPort,
  EventRow,
  RegistrationRow,
  MarkAttendanceData,
  RegisterData,
} from "../../../../application/ports/repositories/events.repository.port";
import type {
  Event,
  EventRegistration,
  EventType,
  EventStatus,
} from "@prisma/client";

/**
 * PrismaEventsRepository — реализация EventsRepositoryPort (B-025).
 * Маппит Prisma-модели в доменные строки. Работает и в транзакции UoW.
 *
 * 3НФ: Event.eventTypeId/statusId — FK на справочники EventType/EventStatus.
 * Домен и API продолжают работать с КОДАМИ ("sport" / "published"):
 * репозиторий подтягивает справочники через include и отдаёт коды в EventRow.
 */
@Injectable()
export class PrismaEventsRepository implements EventsRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  /** 3НФ: тип и статус —FK-справочники, всегда джойним для кодов. */
  private readonly includeDicts = {
    eventType: true,
    status: true,
  } as const;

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
      include: { registrations: true, ...this.includeDicts },
    });
    if (!event) return null;
    const { registrations, ...eventFields } = event;
    return {
      event: this.toRow(eventFields),
      registrations: registrations.map(this.toRegistration),
    };
  }

  async findRegisteredByUserId(userId: string): Promise<EventRow[]> {
    const registrations = await this.db.eventRegistration.findMany({
      where: { userId },
      include: { event: { include: this.includeDicts } },
      orderBy: { event: { startDate: "asc" } },
    });
    return registrations.map((r) => this.toRow(r.event));
  }

  async findRegistration(
    userId: string,
    eventId: number,
  ): Promise<RegistrationRow | null> {
    const reg = await this.db.eventRegistration.findUnique({
      where: { userId_eventId: { userId, eventId } },
    });
    return reg ? this.toRegistration(reg) : null;
  }

  async findRegisteredEventIds(userId: string): Promise<Set<number>> {
    const registrations = await this.db.eventRegistration.findMany({
      where: { userId },
      select: { eventId: true },
    });
    return new Set(registrations.map((r) => r.eventId));
  }

  async registerUser(data: RegisterData): Promise<RegistrationRow> {
    const reg = await this.db.eventRegistration.create({
      data: {
        userId: data.userId,
        eventId: data.eventId,
        registrationType: data.registrationType,
        isCaptain: data.isCaptain,
      },
    });
    return this.toRegistration(reg);
  }

  async unregisterUser(userId: string, eventId: number): Promise<void> {
    await this.db.eventRegistration.deleteMany({
      where: { userId, eventId },
    });
  }

  async countParticipants(eventId: number): Promise<number> {
    return this.db.eventRegistration.count({
      where: { eventId, registrationType: "participant" },
    });
  }

  async countFans(eventId: number): Promise<number> {
    return this.db.eventRegistration.count({
      where: { eventId, registrationType: "fan" },
    });
  }

  async hasCaptain(eventId: number): Promise<boolean> {
    const count = await this.db.eventRegistration.count({
      where: { eventId, isCaptain: true, registrationType: "participant" },
    });
    return count > 0;
  }

  async markAttended(data: MarkAttendanceData): Promise<void> {
    await this.db.eventRegistration.update({
      where: {
        userId_eventId: { userId: data.userId, eventId: data.eventId },
      },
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
    await this.db.eventRegistration.update({
      where: { userId_eventId: { userId, eventId } },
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

  private toRow(
    event: Event & { eventType: EventType; status: EventStatus },
  ): EventRow {
    return {
      id: event.id,
      title: event.title,
      description: event.description,
      fullDescription: event.fullDescription,
      eventType: event.eventType.code,
      category: event.category,
      status: event.status.code,
      startDate: event.startDate,
      endDate: event.endDate,
      registrationDeadline: event.registrationDeadline,
      participantPoints: event.participantPoints,
      fanPoints: event.fanPoints,
      maxParticipants: event.maxParticipants,
      price: event.price,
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
      teamName: event.teamName,
      organizerId: event.organizerId,
      tier: event.tier,
    };
  }

  private toRegistration(reg: EventRegistration): RegistrationRow {
    return {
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
    };
  }
}
