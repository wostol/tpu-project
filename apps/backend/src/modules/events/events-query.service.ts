import { Injectable, NotFoundException } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import {
  EVENTS_REPOSITORY,
  type EventsRepositoryPort,
} from "../../application/ports/repository-tokens";
import {
  STORAGE_PORT,
  type StoragePort,
} from "../../infrastructure/storage/storage.port";
import type {
  EventRow,
  RegistrationRow,
  TeamMembershipInfo,
} from "../../application/ports/repositories/events.repository.port";
import { EventResponseDto } from "./dto/event-response.dto";
import { semesterOfDate } from "../../shared/semester";

/**
 * EventsQueryService — чтения мероприятий (query-сторона, B-025/B-027).
 *
 * Writes (register/unregister/attendance) идут через use cases —
 * здесь только запросы: список, деталь, мои мероприятия, isRegistered.
 *
 * Обращается к репозиторию ПОРТУ (не к Prisma напрямую).
 *
 * ЭТАП Р3 (F-130):
 *   • sport и coverUrl в каждом ответе; NULL обложки → фронт рисует
 *     фолбэк по виду спорта (иконка + цвет, D2);
 *   • teamConfig — ЭФФЕКТИВНАЯ конфигурация команд: переопределение
 *     на событии, иначе дефолт вида спорта;
 *   • myTeam — активная заявка/членство пользователя (логика записи:
 *     члену команды индивидуальная запись не нужна; индивидуальная
 *     запись остаётся для игроков без команды — из них организаторы
 *     собирают команды вне сайта).
 */
@Injectable()
export class EventsQueryService {
  constructor(
    @Inject(EVENTS_REPOSITORY) private readonly events: EventsRepositoryPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async getAllEvents(userId: string | null): Promise<EventResponseDto[]> {
    const [events, myTeams] = await Promise.all([
      this.events.findAll(),
      userId
        ? this.events.findActiveTeamMembershipsByUser(userId)
        : Promise.resolve(new Map<number, TeamMembershipInfo>()),
    ]);
    return Promise.all(
      events.map((e) =>
        this.toResponse(e, userId, false, myTeams.get(e.id) ?? null),
      ),
    );
  }

  async getEventById(
    id: number,
    userId: string | null,
  ): Promise<EventResponseDto> {
    const event = await this.events.findById(id);
    if (!event) {
      throw new NotFoundException(`Мероприятие #${id} не найдено`);
    }
    const myTeam = userId
      ? await this.events.findActiveTeamMembership(userId, id)
      : null;
    return this.toResponse(event, userId, true, myTeam);
  }

  async getMyEvents(userId: string): Promise<EventResponseDto[]> {
    // Э2: Event.teamName удалён — имя команды пользователя на событии
    // выводится из его активного членства (TeamMember → Team.name).
    // Г-1: список строится из строк регистрации С ИСТОРИЕЙ — на событие
    // отдана активная строка, а без неё последняя отменённая (группа
    // «Отменённые записи», «Записаться снова», прошлое «Вы отменили»).
    // Строка передаётся в toResponse напрямую — без N+1 findRegistration.
    const [history, teamNames, myTeams] = await Promise.all([
      this.events.findRegisteredByUserIdWithHistory(userId),
      this.events.findActiveTeamNamesByUser(userId),
      this.events.findActiveTeamMembershipsByUser(userId),
    ]);
    return Promise.all(
      history.map(({ event, registration }) =>
        this.toResponse(
          { ...event, teamName: teamNames.get(event.id) ?? null },
          userId,
          false,
          myTeams.get(event.id) ?? null,
          registration,
        ),
      ),
    );
  }

  /**
   * Эффективная конфигурация команд: событие переопределяет
   * (allowTeams/teamMin/MaxSize), NULL = унаследовать от вида спорта.
   */
  private effectiveTeamConfig(event: EventRow): EventResponseDto["teamConfig"] {
    const { sport } = event;
    const allowTeams = event.allowTeams ?? sport?.isTeam ?? false;
    const minSize = event.teamMinSize ?? sport?.teamMinSize ?? null;
    const maxSize = event.teamMaxSize ?? sport?.teamMaxSize ?? null;
    const overridden =
      event.allowTeams != null ||
      event.teamMinSize != null ||
      event.teamMaxSize != null;
    return {
      allowTeams,
      minSize,
      maxSize,
      maxTeams: event.maxTeams,
      overridden,
    };
  }

  /**
   * Г-4: сезон события — то же правило, что в shared/semester.ts
   * (осень 1.09–31.01, весна 1.02–31.08; январь — зимняя сессия осени).
   * Фронт-зеркало trophySeasons.js давало тот же код — теперь источник один.
   */
  private seasonOf(event: Pick<EventRow, "startDate">): {
    code: string;
    label: string;
  } {
    const { code, label } = semesterOfDate(event.startDate);
    return { code, label };
  }

  private async toResponse(
    event: EventRow,
    userId: string | null,
    includeCounts: boolean,
    myTeam: TeamMembershipInfo | null = null,
    /**
     * Г-1: предвыбранная строка (активная ИЛИ последняя отменённая) —
     * /events/my передаёт выборку репозитория, обходя findRegistration
     * (он знает только АКТИВНЫЕ строки). undefined — вызов без предвыбора
     * (афиша/деталь), null — «строки точно нет».
     */
    preloadedReg?: RegistrationRow | null,
  ): Promise<EventResponseDto> {
    let isRegistered = false;
    let registrationType: string | null = null;
    let userRegistration: EventResponseDto["userRegistration"] = null;

    if (userId) {
      const reg =
        preloadedReg !== undefined
          ? preloadedReg
          : await this.events.findRegistration(userId, event.id);
      if (reg) {
        // «Вы записаны» = АКТИВНАЯ строка; отменённая (Г-1) присутствует
        // в ответе как история, но на афишную семантику не влияет.
        isRegistered = reg.status === "registered" || reg.status === "attended";
        registrationType = isRegistered ? reg.registrationType : null;
        userRegistration = {
          id: reg.id, // Э4: строка имеет собственный id (композитный ключ снят)
          role: reg.registrationType,
          status: reg.status,
          isCaptain: reg.isCaptain,
          // Г-2: «квитанция достижения» — результат, баллы и флаги факта участия.
          result: reg.result,
          pointsAwarded: reg.pointsAwarded,
          hasNomination: reg.hasNomination,
          isInUniversityTeam: reg.isInUniversityTeam,
          registeredAt: reg.registeredAt.toISOString(),
          // Г-1: момент/причина отмены — группа «Отменённые записи».
          cancelledAt: reg.cancelledAt?.toISOString() ?? null,
          cancelReason: reg.cancelReason,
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
      // Р3 (F-130): вид спорта целиком + URL обложки (фолбэк — на фронте).
      sport: event.sport,
      coverUrl: this.storage.publicUrlOf(event.coverKey),
      status: event.status,
      startDate: event.startDate.toISOString(),
      endDate: event.endDate?.toISOString() ?? null,
      registrationDeadline: event.registrationDeadline.toISOString(),
      participantPoints: event.participantPoints,
      fanPoints: event.fanPoints,
      maxParticipants: event.maxParticipants,
      // Вопрос 1 аудита: price удалён (участие бесплатное).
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
      teamConfig: this.effectiveTeamConfig(event),
      myTeam: myTeam
        ? {
            id: myTeam.teamId,
            name: myTeam.teamName,
            status: myTeam.status,
            isCaptain: myTeam.isCaptain,
          }
        : null,
      currentParticipants,
      currentFans,
      season: this.seasonOf(event),
      isRegistered,
      registrationType,
      userRegistration,
    };
  }
}
