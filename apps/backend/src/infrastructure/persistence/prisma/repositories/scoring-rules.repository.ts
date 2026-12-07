import { Inject, Injectable } from "@nestjs/common";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import type {
  ScoringRulesRepositoryPort,
  UpsertScoringRuleData,
} from "../../../../application/ports/repositories/scoring-rules.repository.port";
import { ScoringRule } from "../../../../domain/scoring/scoring-rule.entity";
import type { ScoringRule as ScoringRuleModel } from "@prisma/client";

/**
 * PrismaScoringRulesRepository — реализация ScoringRulesRepositoryPort
 * (B-017/B-025). Возвращает доменные сущности ScoringRule.
 */
@Injectable()
export class PrismaScoringRulesRepository implements ScoringRulesRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  async findAll(): Promise<ScoringRule[]> {
    const rules = await this.db.scoringRule.findMany({
      orderBy: [{ tier: "asc" }, { result: "asc" }],
    });
    return rules.map((r) => new ScoringRule(this.toState(r)));
  }

  async upsert(data: UpsertScoringRuleData): Promise<ScoringRule> {
    const rule = await this.db.scoringRule.upsert({
      where: { tier_result: { tier: data.tier, result: data.result } },
      update: {
        basePoints: data.basePoints,
        appliesToPhysEd: data.appliesToPhysEd,
      },
      create: {
        tier: data.tier,
        result: data.result,
        basePoints: data.basePoints,
        appliesToPhysEd: data.appliesToPhysEd,
      },
    });
    return new ScoringRule(this.toState(rule));
  }

  async remove(id: number): Promise<void> {
    await this.db.scoringRule.delete({ where: { id } });
  }

  private toState(rule: ScoringRuleModel) {
    return {
      tier: rule.tier,
      result: rule.result,
      basePoints: rule.basePoints,
      appliesToPhysEd: rule.appliesToPhysEd,
    };
  }
}
