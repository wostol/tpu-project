import { Injectable, NotFoundException } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import {
  EVENTS_REPOSITORY,
  type EventsRepositoryPort,
} from "../../application/ports/repository-tokens";
import type { EventRow } from "../../application/ports/repositories/events.repository.port";
import { EventResponseDto } from "./dto/event-response.dto";

/**
 * EventsQueryService — чтения мероприятий (query-сторона, B-025/B-027).
 *
 * Writes (register/unregister/attendance) идут через use cases —
 * здесь только запросы: список, деталь, мои мероприятия, isRegistered.
 *
 * Обращается к репозиторию ПОРТУ (не к Prisma напрямую).
 */
@Injectable()
export class EventsQueryService {
  constructor(
    @Inject(EVENTS_REPOSITORY) private readonly events: EventsRepositoryPort,
  ) {}

  async getAllEvents(userId: string | null): Promise<EventResponseDto[]> {
    const events = await this.events.findAll();
    return Promise.all(events.map((e) => this.toResponse(e, userId, false)));
  }

  async getEventById(
    id: number,
    userId: string | null,
  ): Promise<EventResponseDto> {
    const event = await this.events.findById(id);
    if (!event) {
      throw new NotFoundException(`Мероприятие #${id} не найдено`);
    }
    return this.toResponse(event, userId, true);
  }

  async getMyEvents(userId: string): Promise<EventResponseDto[]> {
    // Э2: Event.teamName удалён — имя команды пользователя на событии
    // выводится из его активного членства (TeamMember → Team.name).
    const [events, teamNames] = await Promise.all([
      this.events.findRegisteredByUserId(userId),
      this.events.findActiveTeamNamesByUser(userId),
    ]);
    return Promise.all(
      events.map((e) =>
        this.toResponse(
          { ...e, teamName: teamNames.get(e.id) ?? null },
          userId,
          false,
        ),
      ),
    );
  }

  private async toResponse(
    event: EventRow,
    userId: string | null,
    includeCounts: boolean,
  ): Promise<EventResponseDto> {
    let isRegistered = false;
    let registrationType: string | null = null;
    let userRegistration: EventResponseDto["userRegistration"] = null;

    if (userId) {
      const reg = await this.events.findRegistration(userId, event.id);
      if (reg) {
        isRegistered = true;
        registrationType = reg.registrationType;
        userRegistration = {
          id: reg.id, // Э4: строка имеет собственный id (композитный ключ снят)
          role: reg.registrationType,
          status: reg.status,
          isCaptain: reg.isCaptain,
          registeredAt: reg.registeredAt.toISOString(),
        };
      }
    }

    let currentParticipants = 0;
    let currentFans = 0;
    if (includeCounts) {
      currentParticipants = await this.events.countParticipants(event.id);
      currentFans = await this.events.countFans(event.id);
    }

    return {
      id: event.id,
      title: event.title,
      description: event.description,
      fullDescription: event.fullDescription,
      eventType: event.eventType,
      category: event.category,
      status: event.status,
      startDate: event.startDate.toISOString(),
      endDate: event.endDate?.toISOString() ?? null,
      registrationDeadline: event.registrationDeadline.toISOString(),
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
      tier: event.tier,
      currentParticipants,
      currentFans,
      isRegistered,
      registrationType,
      userRegistration,
    };
  }
}
