import { Controller, Get, Inject } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse } from "@nestjs/swagger";
import { Public } from "../../common/decorators/public.decorator";
import { LevelsService } from "./levels.service";
import { LevelResponseDto } from "./dto/level-response.dto";
import {
  SCORING_RULES_REPOSITORY,
  type ScoringRulesRepositoryPort,
} from "../../application/ports/repository-tokens";

/**
 * LevelsController — публичные справочники правил программы (B-031).
 *
 * @Public(): JwtAuthGuard глобальный, а правила программы видны и гостю.
 *
 *  GET /api/levels              — уровни (пороги, призы, бонусы)
 *  GET /api/levels/scoring-rules — матрица начислений (tier × result).
 *
 * Slop-аудит (эвристика «дублирующий источник истины»): числа матрицы
 * хардкодились на фронте (levelsData.POINTS_MATRIX) и уже разошлись с
 * сидом (уровень inst отсутствовал, подписи не совпадали). Публичная
 * страница правил теперь читает матрицу из БД — единственный источник,
 * админ-CRUD (admin/scoring-rules) меняет её на обоих носителях сразу.
 */
@ApiTags("levels")
@Controller("levels")
export class LevelsController {
  constructor(
    private readonly levelsService: LevelsService,
    @Inject(SCORING_RULES_REPOSITORY)
    private readonly scoringRules: ScoringRulesRepositoryPort,
  ) {}

  @Get()
  @Public()
  @ApiOperation({ summary: "Список уровней программы лояльности" })
  @ApiResponse({
    status: 200,
    description: "Уровни, отсортированные по возрастанию порога",
    type: [LevelResponseDto],
  })
  async getLevels(): Promise<LevelResponseDto[]> {
    return this.levelsService.getLevels();
  }

  @Get("scoring-rules")
  @Public()
  @ApiOperation({
    summary:
      "Матрица правил начисления баллов (публичные правила программы, ТЗ табл. 19)",
  })
  @ApiResponse({
    status: 200,
    description: "Правила tier × result, отсортированные по масштабу",
  })
  async listScoringRules() {
    // Сущность ScoringRule держит состояние приватным (только геттеры) —
    // JSON.stringify такие поля не выносит. Отдаём plain-объекты.
    const rules = await this.scoringRules.findAll();
    return rules.map((r) => ({
      tier: r.tier,
      result: r.result,
      basePoints: r.basePoints,
      appliesToPhysEd: r.appliesToPhysEd,
    }));
  }
}
