import { ValidationDomainError } from "../shared/domain-error";
import {
  ScoringRule,
  type ScoringResult,
  type ScoringTier,
} from "./scoring-rule.entity";

/**
 * ScoringService — ЧИСТЫЙ доменный алгоритм начисления баллов (B-017).
 *
 * Не зависит от NestJS/Prisma — тестируется изолированно (I-004 будет
 * покрывать все комбинации типа/результата/бонусов).
 *
 * Формула: base(tier, result) + бонусы:
 *   - капитан:        +30
 *   - номинация:      +70
 *   - сборная универа: +100
 *
 * Правила берутся из переданного списка (из БД, сидируются по ТЗ),
 * при отсутствии правила — фолбэк-матрица ТЗ табл. 19.
 */

export const CAPTAIN_BONUS = 30;
export const NOMINATION_BONUS = 70;
export const UNIVERSITY_TEAM_BONUS = 100;

export interface ScoringInput {
  tier: string;
  result: string;
  isCaptain: boolean;
  hasNomination: boolean;
  isInUniversityTeam: boolean;
}

export interface ScoringOutcome {
  points: number;
  basePoints: number;
  bonusPoints: number;
  /**
   * Часть начисления, учитываемая в бонусе по физ-ре (LR7 2.2 п.6,
   * C.03.01.01): базовые баллы, если правило масштаба даёт бонус физ-ре,
   * плюс ролевые бонусы (капитан/номинация/сборная) — они зачитываются
   * независимо от масштаба мероприятия.
   */
  physEdPoints: number;
  /** Правило найдено в БД или взят фолбэк ТЗ. */
  fromRule: boolean;
  /** Начисление учитывается в бонусе физ-ры (physEdPoints > 0). */
  appliesToPhysEd: boolean;
}

export class ScoringService {
  constructor(private readonly rules: ScoringRule[]) {}

  calculate(input: ScoringInput): ScoringOutcome {
    const result = this.normalizeResult(input.result);

    const rule = this.rules.find((r) => r.matches(input.tier, result));
    let basePoints: number;
    let fromRule: boolean;

    if (rule) {
      basePoints = rule.basePoints;
      fromRule = true;
    } else {
      const fallback = ScoringRule.fallbackPoints(input.tier, result);
      if (fallback == null) {
        throw new ValidationDomainError(
          `Не найдено правило начисления для масштаба «${input.tier}» и результата «${result}»`,
        );
      }
      basePoints = fallback;
      fromRule = false;
    }

    const bonusPoints =
      (input.isCaptain ? CAPTAIN_BONUS : 0) +
      (input.hasNomination ? NOMINATION_BONUS : 0) +
      (input.isInUniversityTeam ? UNIVERSITY_TEAM_BONUS : 0);

    // LR7 2.2 п.6: в бонус физ-ре идут базовые баллы правила (если
    // масштаб даёт бонус) + ролевые бонусы (капитан/номинация/сборная)
    // независимо от масштаба мероприятия.
    const physEdPoints = (rule?.appliesToPhysEd ? basePoints : 0) + bonusPoints;

    return {
      points: basePoints + bonusPoints,
      basePoints,
      bonusPoints,
      physEdPoints,
      fromRule,
      appliesToPhysEd: physEdPoints > 0,
    };
  }

  private normalizeResult(result: string): ScoringResult {
    switch (result) {
      case "participation":
      case "prize":
      case "winner":
        return result as ScoringResult;
      default:
        throw new ValidationDomainError(
          `Недопустимый результат участника: «${result}»`,
        );
    }
  }
}

export type { ScoringRule, ScoringTier };
