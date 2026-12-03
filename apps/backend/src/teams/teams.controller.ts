import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  ParseIntPipe,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
} from "@nestjs/swagger";
import { TeamsService } from "./teams.service";
import { CreateTeamDto } from "./dto/create-team.dto";
import { TeamResponseDto } from "./dto/team-response.dto";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { OptionalJwtAuthGuard } from "../common/guards/optional-jwt-auth.guard";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { Public } from "../common/decorators/public.decorator";
import type { AuthUser } from "../common/interfaces/auth-user.interface";

/**
 * TeamsController — HTTP-слой команд.
 *
 * Endpoint'ы:
 *   GET    /api/teams/my                         — мои команды (капитан/участник) (auth)
 *   GET    /api/events/:id/teams                 — список команд мероприятия (optional auth)
 *   POST   /api/events/:id/teams                 — капитан создаёт команду (auth)
 *   POST   /api/teams/:id/join                   — подать заявку на вступление (auth)
 *   POST   /api/teams/:id/members/:userId/approve — капитан одобряет (auth)
 *   POST   /api/teams/:id/members/:userId/reject  — капитан отклоняет (auth)
 *   DELETE /api/teams/:id/leave                  — выйти / распустить команду (auth)
 */
@ApiTags("teams")
@Controller()
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  // ─── Мои команды (ДО 'teams/:id' — порядок маршрутов) ─────────────────
  @Get("teams/my")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Мои команды (капитан/участник)" })
  async listMy(@CurrentUser() user: AuthUser) {
    return this.teamsService.listMy(user);
  }

  // ─── Команды мероприятия ──────────────────────────────────────────────
  @Get("events/:id/teams")
  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: "Список команд мероприятия" })
  @ApiResponse({ status: 200, type: [TeamResponseDto] })
  async listForEvent(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user?: AuthUser,
  ): Promise<TeamResponseDto[]> {
    return this.teamsService.listForEvent(id, user ?? null);
  }

  @Post("events/:id/teams")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Создать команду (капитан)" })
  async createTeam(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: CreateTeamDto,
    @CurrentUser() user: AuthUser,
  ): Promise<TeamResponseDto> {
    return this.teamsService.createTeam(id, user, dto.name);
  }

  // ─── Действия с командой ──────────────────────────────────────────────
  @Post("teams/:id/join")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Подать заявку на вступление" })
  async joinTeam(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ): Promise<TeamResponseDto> {
    return this.teamsService.joinTeam(id, user);
  }

  @Post("teams/:id/members/:userId/approve")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Одобрить заявку (капитан)" })
  async approveMember(
    @Param("id", ParseIntPipe) id: number,
    @Param("userId", ParseIntPipe) userId: number,
    @CurrentUser() user: AuthUser,
  ): Promise<TeamResponseDto> {
    return this.teamsService.setMemberStatus(id, userId, user, "approved");
  }

  @Post("teams/:id/members/:userId/reject")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Отклонить заявку (капитан)" })
  async rejectMember(
    @Param("id", ParseIntPipe) id: number,
    @Param("userId", ParseIntPipe) userId: number,
    @CurrentUser() user: AuthUser,
  ): Promise<TeamResponseDto> {
    return this.teamsService.setMemberStatus(id, userId, user, "rejected");
  }

  @Delete("teams/:id/leave")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Выйти из команды / распустить (капитан)" })
  async leaveTeam(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.teamsService.leaveTeam(id, user);
  }
}
