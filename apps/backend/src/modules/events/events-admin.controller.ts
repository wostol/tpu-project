import {
  Body,
  Controller,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
  UseInterceptors,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import {
  MarkAttendanceDto,
  UpdateEventTierDto,
} from "./dto/mark-attendance.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/decorators/audit.decorator";
import { AuditInterceptor } from "../../common/interceptors/audit.interceptor";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/interfaces/auth-user.interface";
import { MarkAttendanceUseCase } from "../../application/use-cases/events/mark-attendance.use-case";
import { Inject } from "@nestjs/common";
import {
  EVENTS_REPOSITORY,
  type EventsRepositoryPort,
} from "../../application/ports/repository-tokens";

/**
 * EventsAdminController — админ-эндпоинты мероприятий (B-018, B-023).
 *
 *   POST /api/events/:id/attendance — отметка присутствия (FA.03.01):
 *   админ отмечает → система автоматически начисляет баллы (B-017).
 *   PUT  /api/events/:id/tier — масштаб для матрицы начисления (B-017).
 *
 * Все действия — @Roles('ADMIN') + @Audit (B-030).
 */
@ApiTags("events-admin")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(AuditInterceptor)
@Controller("events")
export class EventsAdminController {
  constructor(
    private readonly markAttendanceUseCase: MarkAttendanceUseCase,
    @Inject(EVENTS_REPOSITORY) private readonly events: EventsRepositoryPort,
  ) {}

  /**
   * B-018: массовая отметка присутствия + автоначисление баллов.
   * Идемпотентна: повторная отметка не начисляет баллы дважды.
   */
  @Post(":id/attendance")
  @Roles("ADMIN")
  @Audit("mark-attendance", "Event")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Отметить присутствие + начислить баллы (админ)" })
  async markAttendance(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: MarkAttendanceDto,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.markAttendanceUseCase.execute(
      id,
      user.id,
      dto.attendances.map((a) => ({
        userId: a.userId,
        isPresent: a.isPresent,
        ...(a.result && { result: a.result }),
        ...(a.isCaptain != null && { isCaptain: a.isCaptain }),
        ...(a.hasNomination != null && { hasNomination: a.hasNomination }),
        ...(a.isInUniversityTeam != null && {
          isInUniversityTeam: a.isInUniversityTeam,
        }),
      })),
    );
    return {
      success: true,
      ...result,
    };
  }

  /** B-023: управление масштабом мероприятия (матрица начисления). */
  @Put(":id/tier")
  @Roles("ADMIN")
  @Audit("update-event-tier", "Event")
  @ApiOperation({ summary: "Масштаб мероприятия: dorm/inst/univ/top" })
  async updateTier(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateEventTierDto,
  ) {
    // Тонкий CRUD справочного поля — прямой вызов порта (B-023).
    await this.events.updateTier(id, dto.tier);
    return { id, tier: dto.tier };
  }
}
