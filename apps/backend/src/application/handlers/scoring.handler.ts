import { Inject, Injectable } from "@nestjs/common";
import {
  SCORING_RULES_REPOSITORY,
  type ScoringRulesRepositoryPort,
} from "../ports/repository-tokens";
import {
  ScoringService,
  type ScoringOutcome,
} from "../../domain/scoring/scoring.service";
import type { AttendanceEntry } from "../../domain/event/events/attendance-marked.event";

/**
 * ScoringHandler — расчёт баллов по матрице правил (B-017, B-024).
 *
 * По диаграмме 2 дорожной карты — отдельный класс, «считает баллы».
 * Здесь вызывается синхронно из транзакции MarkAttendanceUseCase (B-018
 * требует атомарность отметки и начисления), а НЕ через шину — так
 * начисление не может «потеряться» как async side-effect. Выделен в
 * отдельный класс для изолированного тестирования (все комбинации
 * масштаб/результат/бонусы, задача I-004).
 */
@Injectable()
export class ScoringHandler {
  constructor(
    @Inject(SCORING_RULES_REPOSITORY)
    private readonly rulesRepo: ScoringRulesRepositoryPort,
  ) {}

  /**
   * Считает баллы для каждой записи присутствия.
   * Формула — доменный ScoringService (B-017): base(tier, result)
   * + капитан +30 + номинация +70 + сборная +100.
   */
  async calculateAwards(
    eventTier: string,
    eventTitle: string,
    entries: AttendanceEntry[],
    captainOf: Map<string, boolean>,
  ): Promise<ScoringAward[]> {
    const rules = await this.rulesRepo.findAll();
    const scoring = new ScoringService(rules);

    const awards: ScoringAward[] = [];
    for (const entry of entries) {
      if (!entry.isPresent) continue;
      const outcome: ScoringOutcome = scoring.calculate({
        tier: eventTier,
        result: entry.result ?? "participation",
        isCaptain: entry.isCaptain ?? captainOf.get(entry.userId) ?? false,
        hasNomination: entry.hasNomination ?? false,
        isInUniversityTeam: entry.isInUniversityTeam ?? false,
      });
      awards.push({
        userId: entry.userId,
        ...outcome,
        isCaptain: entry.isCaptain ?? captainOf.get(entry.userId) ?? false,
        reason: `«${eventTitle}»: ${outcome.basePoints} за ${entry.result ?? "participation"}${outcome.bonusPoints ? ` + бонусы ${outcome.bonusPoints}` : ""}`,
      });
    }
    return awards;
  }
}

export interface ScoringAward extends ScoringOutcome {
  userId: string;
  isCaptain: boolean;
  reason: string;
}
