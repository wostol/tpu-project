/**
 * ScoringRule — доменная сущность правила начисления баллов (B-017).
 *
 * Матрица ТЗ таблица 19: 4 масштаба × 3 результата + бонусы.
 */

/** Масштаб мероприятия (ТЗ табл. 19). */
export const SCORING_TIERS = ["dorm", "inst", "univ", "top"] as const;
export type ScoringTier = (typeof SCORING_TIERS)[number];

/** Результат участника (ТЗ табл. 19). */
export const SCORING_RESULTS = ["participation", "prize", "winner"] as const;
export type ScoringResult = (typeof SCORING_RESULTS)[number];

export interface ScoringRuleState {
  tier: string;
  result: string;
  basePoints: number;
  appliesToPhysEd: boolean;
}

export class ScoringRule {
  constructor(private readonly state: ScoringRuleState) {}

  get tier(): string {
    return this.state.tier;
  }

  get result(): string {
    return this.state.result;
  }

  get basePoints(): number {
    return this.state.basePoints;
  }

  /** Начисление по правилу учитывается в бонусе физ-ры (B-016). */
  get appliesToPhysEd(): boolean {
    return this.state.appliesToPhysEd;
  }

  matches(tier: string, result: string): boolean {
    return this.state.tier === tier && this.state.result === result;
  }

  /**
   * Базовые значения матрицы ТЗ табл. 19 — фолбэк, если таблица
   * ScoringRule пуста (правила не просидированы).
   * dorm: 20/30/40, inst: 30/40/50, univ: 45/65/90, top: 90/130/170.
   */
  static fallbackPoints(tier: string, result: string): number | null {
    const matrix: Record<string, Record<string, number>> = {
      dorm: { participation: 20, prize: 30, winner: 40 },
      inst: { participation: 30, prize: 40, winner: 50 },
      univ: { participation: 45, prize: 65, winner: 90 },
      top: { participation: 90, prize: 130, winner: 170 },
    };
    return matrix[tier]?.[result] ?? null;
  }
}
