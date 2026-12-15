import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import {
  IsInt,
  IsOptional,
  IsString,
  IsNotEmpty,
  Min,
  Max,
  MaxLength,
} from "class-validator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/decorators/audit.decorator";
import { AuditInterceptor } from "../../common/interceptors/audit.interceptor";
import { Inject } from "@nestjs/common";
import {
  LEVELS_REPOSITORY,
  type LevelsRepositoryPort,
} from "../../application/ports/repository-tokens";
import {
  SCORING_RULES_REPOSITORY,
  type ScoringRulesRepositoryPort,
} from "../../application/ports/repository-tokens";
import { UpsertScoringRuleDto } from "../shop/dto/admin-shop.dto";

/** B-023: DTO создания/обновления уровня. */
export class UpsertLevelDto {
  @IsString()
  @MaxLength(100)
  name!: string;

  @IsInt()
  @Min(0)
  minPoints!: number;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  bonusPercent?: number;

  @IsOptional()
  @IsString()
  prize?: string | null;

  @IsOptional()
  @IsString()
  color?: string;

  /**
   * Машинный код (registration/bronze/silver/gold/platinum/siberian) —
   * Э1 (К7): ОБЯЗАТЕЛЕН: на нём держится скидка «Платинового льва»
   * (B-021) и связи сеансов/экспорта.
   */
  @IsString()
  @IsNotEmpty()
  @MaxLength(40)
  code!: string;
}

/**
 * LevelsAdminController — CRUD справочников «Уровни и призы» (B-023,
 * ТЗ C.02.03) и «Правила начисления» (ТЗ C.02.04, B-017).
 *
 * Управление через Swagger UI / curl (админ-сайта нет — B-023).
 */
@ApiTags("levels-admin")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(AuditInterceptor)
@Controller("admin")
export class LevelsAdminController {
  constructor(
    @Inject(LEVELS_REPOSITORY) private readonly levels: LevelsRepositoryPort,
    @Inject(SCORING_RULES_REPOSITORY)
    private readonly scoringRules: ScoringRulesRepositoryPort,
  ) {}

  // ─── Уровни и призы (C.02.03) ───────────────────────────────────────────

  @Post("levels")
  @ApiOperation({ summary: "Создать уровень" })
  @Roles("ADMIN")
  @Audit("create-level", "Level")
  @ApiOperation({ summary: "Создать уровень (B-023)" })
  createLevel(@Body() dto: UpsertLevelDto) {
    return this.levels.create(dto);
  }

  @Put("levels/:id")
  @ApiOperation({ summary: "Изменить уровень (порог/цвет/бонус)" })
  @Roles("ADMIN")
  @Audit("update-level", "Level")
  updateLevel(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpsertLevelDto,
  ) {
    return this.levels.update(id, dto);
  }

  @Delete("levels/:id")
  @ApiOperation({ summary: "Удалить уровень" })
  @Roles("ADMIN")
  @Audit("delete-level", "Level")
  async removeLevel(@Param("id", ParseIntPipe) id: number) {
    await this.levels.remove(id);
    return { success: true };
  }

  // ─── Правила начисления (C.02.04, B-017) ────────────────────────────────

  @Get("scoring-rules")
  @Roles("ADMIN")
  @ApiOperation({ summary: "Матрица правил начисления (ТЗ табл. 19)" })
  listScoringRules() {
    return this.scoringRules.findAll();
  }

  @Put("scoring-rules")
  @ApiOperation({ summary: "Upsert правила начисления (B-017)" })
  @Roles("ADMIN")
  @Audit("upsert-scoring-rule", "ScoringRule")
  @ApiOperation({ summary: "Создать/обновить правило (upsert tier+result)" })
  upsertScoringRule(@Body() dto: UpsertScoringRuleDto) {
    return this.scoringRules.upsert(dto);
  }

  @Delete("scoring-rules/:id")
  @ApiOperation({ summary: "Удалить правило начисления (B-017)" })
  @Roles("ADMIN")
  @Audit("delete-scoring-rule", "ScoringRule")
  async removeScoringRule(@Param("id", ParseIntPipe) id: number) {
    await this.scoringRules.remove(id);
    return { success: true };
  }
}
