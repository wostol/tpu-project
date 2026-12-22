import {
  Controller,
  Get,
  Query,
  Res,
  UseGuards,
  StreamableFile,
} from "@nestjs/common";
import { Response } from "express";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import { IsIn, IsOptional, IsString } from "class-validator";
import { ReportsService } from "./reports.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";

class PhysEdBonusQueryDto {
  /** Семестр: autumn_2025 | spring_2026 (по умолчанию — текущий). */
  @IsOptional()
  @IsString()
  semester?: string;

  /** Формат: json (по умолчанию) | csv | xlsx (B-022). */
  @IsOptional()
  @IsIn(["json", "csv", "xlsx"])
  format?: "json" | "csv" | "xlsx";
}

/**
 * ReportsController — экспорт отчётов для кафедры ФФК (B-022).
 *
 *   GET /api/reports/phys-ed-bonus?semester=autumn_2025&format=json|csv|xlsx
 *
 * Доступ: ADMIN или PF — преподаватель физического воспитания
 * (роль PF добавлена по B-022).
 */
@ApiTags("reports")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles("ADMIN", "PF")
@Controller("reports")
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get("phys-ed-bonus")
  @ApiOperation({
    summary: "Экспорт бонусов физ-ры за семестр (JSON/CSV/XLSX)",
  })
  async physEdBonus(
    @Query() query: PhysEdBonusQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<unknown> {
    const semester = query.semester ?? this.currentSemester();
    const format = query.format ?? "json";
    const rows = await this.reportsService.physEdBonusReport(semester);

    if (format === "csv") {
      res.set({
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="phys-ed-bonus_${semester}.csv"`,
      });
      return this.reportsService.toCsv(rows);
    }

    if (format === "xlsx") {
      const buffer = await this.reportsService.toXlsx(rows);
      res.set({
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="phys-ed-bonus_${semester}.xlsx"`,
      });
      return new StreamableFile(buffer);
    }

    // json — дефолт
    return {
      semester,
      generatedAt: new Date().toISOString(),
      count: rows.length,
      rows,
    };
  }

  /** Текущий семестр по дате (Irkutsk/MSK не критично — границы UTC). */
  private currentSemester(): string {
    const now = new Date();
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth() + 1; // 1-12
    // Сентябрь-декабрь → осенний семестр текущего года.
    if (month >= 9) return `autumn_${year}`;
    // Январь → осенний семестр прошлого года (заканчивается).
    if (month === 1) return `autumn_${year - 1}`;
    // Февраль-июнь → весенний семестр текущего года.
    return `spring_${year}`;
  }
}
