import type { ScoringRule } from "../../../domain/scoring/scoring-rule.entity";

/**
 * ScoringRulesRepositoryPort — порт репозитория правил начисления (B-017/B-025).
 */

export interface UpsertScoringRuleData {
  tier: string;
  result: string;
  basePoints: number;
  appliesToPhysEd: boolean;
}

export interface ScoringRulesRepositoryPort {
  findAll(): Promise<ScoringRule[]>;
  upsert(data: UpsertScoringRuleData): Promise<ScoringRule>;
  remove(id: number): Promise<void>;
}
