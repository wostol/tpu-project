import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  EVENTS_REPOSITORY,
  LEVELS_REPOSITORY,
  USERS_REPOSITORY,
  type EventsRepositoryPort,
  type LevelsRepositoryPort,
  type UsersRepositoryPort,
} from "../../ports/repository-tokens";
import { EVENT_BUS_PORT, type IEventBusPort } from "../../ports/event-bus.port";
import {
  UNIT_OF_WORK,
  type UnitOfWorkPort,
} from "../../ports/unit-of-work.port";
import { NotFoundDomainError } from "../../../domain/shared/domain-error";
import { EventAggregate } from "../../../domain/event/event.aggregate";
import {
  AttendanceMarked,
  type AttendanceEntry,
} from "../../../domain/event/events/attendance-marked.event";
import { PointsAwarded } from "../../../domain/user/events/points-awarded.event";
import { UserAggregate } from "../../../domain/user/user.aggregate";
import {
  ScoringHandler,
  type ScoringAward,
} from "../../handlers/scoring.handler";
import { PhysEdBonusHandler } from "../../handlers/phys-ed-bonus.handler";

/**
 * MarkAttendanceUseCase — «отметка присутствия» + автоначисление (B-018, P0).
 *
 * ТЗ FA.03.01/FA.03.02: админ отмечает присутствие → система автоматически
 * начисляет баллы.
 *
 * Flow (строго по B-018):
 *   1. Загрузить событие + регистрации (EventAggregate валидирует).
 *   2. Для каждого присутствующего посчитать баллы через
 *      ScoringService.calculatePoints (ScoringHandler, B-017).
 *   3. В ОДНОЙ транзакции (UnitOfWork):
 *        - EventRegistration.status = 'attended' (+ result, флаги, pointsAwarded)
 *        - User.totalPoints/lifetimePoints — через UserAggregate (B-026)
 *        - PointsHistory — запись создаёт агрегат
 *        - User.physEdBonus — через PhysEdBonusHandler (B-016)
 *   4. После коммита опубликовать AttendanceMarked и PointsAwarded →
 *      триггерят level-up check (LevelUpHandler, B-019), notifications,
 *      audit (B-024).
 *
 * Идемпотентность: повторная отметка пользователя, у которого уже
 * status='attended' и pointsAwarded>0, НЕ начисляет баллы повторно
 * (пропускается). Это защита от двойного клика админа.
 */
@Injectable()
export class MarkAttendanceUseCase {
  private readonly logger = new Logger(MarkAttendanceUseCase.name);

  constructor(
    @Inject(EVENTS_REPOSITORY) private readonly events: EventsRepositoryPort,
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepositoryPort,
    @Inject(LEVELS_REPOSITORY) private readonly levels: LevelsRepositoryPort,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWorkPort,
    @Inject(EVENT_BUS_PORT) private readonly bus: IEventBusPort,
    private readonly scoringHandler: ScoringHandler,
    private readonly physEdBonusHandler: PhysEdBonusHandler,
  ) {}

  async execute(
    eventId: number,
    markedBy: string,
    entries: AttendanceEntry[],
  ): Promise<MarkAttendanceResult> {
    // 1. Загрузка + валидация доменом.
    const found = await this.events.findByIdWithRegistrations(eventId);
    if (!found) {
      throw new NotFoundDomainError(`Мероприятие #${eventId} не найдено`);
    }
    const aggregate = new EventAggregate(found.event, found.registrations);

    const captainOf = new Map<string, boolean>();
    for (const reg of found.registrations) {
      if (reg.isCaptain) captainOf.set(reg.userId, true);
    }

    // Валидация каждой записи + идемпотентный пропуск уже отмеченных.
    const toMark: AttendanceEntry[] = [];
    const skipped: string[] = [];
    for (const entry of entries) {
      aggregate.validateAttendance(
        entry.userId,
        entry.isPresent,
        entry.result,
        entry.isCaptain,
        entry.hasNomination,
        entry.isInUniversityTeam,
      );
      const existing = aggregate.findRegistration(entry.userId);
      if (existing && !entry.isPresent && existing.status === "attended") {
        skipped.push(entry.userId);
        continue;
      }
      if (
        existing &&
        entry.isPresent &&
        existing.status === "attended" &&
        existing.pointsAwarded > 0
      ) {
        // Уже отмечен и баллы уже начислены — идемпотентный пропуск.
        skipped.push(entry.userId);
        continue;
      }
      toMark.push(entry);
    }

    const presentEntries = toMark.filter((e) => e.isPresent);
    const awards: ScoringAward[] = await this.scoringHandler.calculateAwards(
      aggregate.tier,
      aggregate.title,
      presentEntries,
      captainOf,
    );

    // 3. Единая транзакция (B-018).
    const txResult = await this.uow.run(async (repos) => {
      // 3a. Отметки присутствия.
      for (const entry of toMark) {
        if (!entry.isPresent) continue;
        await repos.events.markAttended({
          userId: entry.userId,
          eventId,
          result: entry.result ?? "participation",
          isCaptain: entry.isCaptain ?? captainOf.get(entry.userId) ?? false,
          hasNomination: entry.hasNomination ?? false,
          isInUniversityTeam: entry.isInUniversityTeam ?? false,
        });
      }

      // 3b. Начисление баллов — ТОЛЬКО через UserAggregate (B-026).
      const awardedEvents: PointsAwarded[] = [];
      for (const award of awards) {
        // Модалка «Детали операции» (аудит профиля): связь записи журнала
        // с регистрацией — фронт получает relatedEventId и контекст
        // участия (результат/капитан/сборная/команда) без парсинга reason.
        const registration = found.registrations.find(
          (r) => r.userId === award.userId,
        );
        const relatedRegistrationId = registration?.id ?? null;
        const snapshot = await repos.users.findByIdWithLevel(award.userId);
        if (!snapshot) {
          throw new NotFoundDomainError(
            `Пользователь ${award.userId} не найден`,
          );
        }
        const user = new UserAggregate(snapshot);
        const history = user.awardPoints(award.points, award.reason);

        // 3c. physEdBonus (B-016, LR7 2.2 п.6) — процент уровня от
        // физра-eligible части начисления (база по правилу масштаба +
        // капитан/номинация/сборная).
        const physEdBonus = this.physEdBonusHandler.computeBonus(
          award.physEdPoints,
          snapshot.levelBonusPercent,
        );
        const bonusHistory = physEdBonus
          ? user.addPhysEdBonus(
              physEdBonus,
              `${award.reason} → +${physEdBonus} бонус физ-ра`,
            )
          : null;

        // К1 (аудит): дельты вместо абсолютов — параллельные начисления
        // (отметки разных событий одному студенту) не затирают друг друга.
        await repos.users.applyPointsChange(user.id, {
          totalPointsDelta: history.points,
          lifetimePointsDelta: history.points,
          ...(physEdBonus ? { physEdBonusDelta: bonusHistory!.points } : {}),
        });
        await repos.pointsHistory.create({
          userId: user.id,
          ...history,
          relatedRegistrationId,
        });
        if (bonusHistory) {
          await repos.pointsHistory.create({
            userId: user.id,
            ...bonusHistory,
            relatedRegistrationId,
          });
        }

        // Фиксируем начисленное на регистрации (идемпотентность повторов).
        await repos.events.setPointsAwarded(
          award.userId,
          eventId,
          award.points,
        );

        awardedEvents.push(
          new PointsAwarded(
            user.id,
            award.points,
            user.lifetimePoints,
            snapshot.levelBonusPercent,
            award.physEdPoints > 0,
            award.reason,
          ),
        );
      }

      return { awardedEvents };
    });

    // 4. После коммита — события (B-024): level-up, уведомления, аудит.
    //    Публикуем только ФАКТИЧЕСКИ отмеченные записи (не skipped) —
    //    иначе повторная отметка плодит дубли уведомлений.
    const attendanceEvent = new AttendanceMarked(
      eventId,
      aggregate.title,
      markedBy,
      toMark,
    );
    await this.bus.publishAll([attendanceEvent, ...txResult.awardedEvents]);

    this.logger.log(
      `Отмечено присутствие на «${aggregate.title}»: отмечено ${toMark.filter((e) => e.isPresent).length}, пропущено ${skipped.length}, начислено ${awards.length}`,
    );

    return {
      eventId,
      marked: toMark.filter((e) => e.isPresent).length,
      skipped: skipped.length,
      awards: awards.map((a) => ({
        userId: a.userId,
        points: a.points,
        basePoints: a.basePoints,
        bonusPoints: a.bonusPoints,
        reason: a.reason,
      })),
    };
  }
}

export interface MarkAttendanceResult {
  eventId: number;
  marked: number;
  skipped: number;
  awards: Array<{
    userId: string;
    points: number;
    basePoints: number;
    bonusPoints: number;
    reason: string;
  }>;
}
