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
  /** Правило найдено в БД или взят фолбэк ТЗ. */
  fromRule: boolean;
  /** Начисление учитывается в бонусе физ-ры (B-016). */
  appliesToPhysEd: boolean;
}

export class ScoringService {
  constructor(private readonly rules: ScoringRule[]) {}

  calculate(input: ScoringInput): ScoringOutcome {
    const result = this.normalizeResult(input.result);

    const rule = this.rules.find((r) => r.matches(input.tier, result));
    let basePoints: number;
    let appliesToPhysEd: boolean;
    let fromRule: boolean;

    if (rule) {
      basePoints = rule.basePoints;
      appliesToPhysEd = rule.appliesToPhysEd;
      fromRule = true;
    } else {
      const fallback = ScoringRule.fallbackPoints(input.tier, result);
      if (fallback == null) {
        throw new ValidationDomainError(
          `Не найдено правило начисления для масштаба «${input.tier}» и результата «${result}»`,
        );
      }
      basePoints = fallback;
      appliesToPhysEd = false;
      fromRule = false;
    }

    const bonusPoints =
      (input.isCaptain ? CAPTAIN_BONUS : 0) +
      (input.hasNomination ? NOMINATION_BONUS : 0) +
      (input.isInUniversityTeam ? UNIVERSITY_TEAM_BONUS : 0);

    return {
      points: basePoints + bonusPoints,
      basePoints,
      bonusPoints,
      fromRule,
      appliesToPhysEd,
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
