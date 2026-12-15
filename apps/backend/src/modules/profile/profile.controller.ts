import {
  Body,
  Controller,
  Get,
  Put,
  Query,
  UseGuards,
  Param,
  ParseIntPipe,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import { IsOptional, IsString, MaxLength } from "class-validator";
import { ProfileService } from "./profile.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/interfaces/auth-user.interface";

/** Р3 (F-133, D10): тело PUT /profile/pd-consent. */
export class AcceptPdConsentDto {
  /** Версия принимаемого текста (пусто = актуальная на бэкенде). */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  version?: string;

  /** Источник факта: banner (плашка на входе) | sso_first_login | … */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  source?: string;
}

/**
 * ProfileController — HTTP-слой профиля (B-031: modules/).
 *
 *   GET  /api/profile/me            — профиль (B-016: physEdBonus, B-019: призы,
 *                                     B-031: achievements — только полученные,
 *                                     [{code, awardedAt}]; Р3: pdConsent)
 *   GET  /api/profile/achievements  — витрина достижений: весь справочник +
 *                                     achieved/awardedAt/progress (B-031)
 *   GET  /api/profile/points        — история баллов (страница)
 *   GET  /api/profile/orders        — мои заказы
 *   PUT  /api/profile/pd-consent    — фиксация согласия на ПДн (Р3, D10)
 */
@ApiTags("profile")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("profile")
export class ProfileController {
  constructor(private profileService: ProfileService) {}

  @Get("orders")
  @ApiOperation({ summary: "Мои заказы (история покупок)" })
  getOrders(@CurrentUser() user: AuthUser) {
    return this.profileService.getOrders(user.id);
  }

  @Get("orders/:id")
  @ApiOperation({ summary: "Детали моего заказа" })
  getOrder(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.profileService.getOrderById(id, user.id);
  }

  @Get("points")
  @ApiOperation({ summary: "История баллов (постранично)" })
  getPointsHistory(
    @CurrentUser("id") userId: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.profileService.getPoints(
      userId,
      Math.max(1, Number(page) || 1),
      Math.min(50, Math.max(1, Number(limit) || 10)),
    );
  }

  @Get("me")
  @ApiOperation({ summary: "Профиль: баланс, уровень, история" })
  getMe(@CurrentUser("id") userId: string) {
    return this.profileService.getMe(userId);
  }

  /**
   * Р3 (F-133, D10): фиксация согласия на обработку персональных данных
   * нижней плашкой при первом входе. Факт: дата + версия + источник.
   */
  @Put("pd-consent")
  @ApiOperation({ summary: "Зафиксировать согласие на обработку ПДн (D10)" })
  acceptPdConsent(
    @CurrentUser("id") userId: string,
    @Body() dto: AcceptPdConsentDto,
  ) {
    return this.profileService.acceptPdConsent(userId, dto.version, dto.source);
  }

  // B-031: витрина достижений — справочник витрины вынесен из /me в отдельный
  // эндпоинт (статичные данные не должны дублироваться в каждом ответе
  // профиля); вкладка «Достижения» грузит его лениво.
  @Get("achievements")
  @ApiOperation({ summary: "Витрина достижений (факты получения)" })
  getAchievementsShowcase(@CurrentUser("id") userId: string) {
    return this.profileService.getAchievementsShowcase(userId);
  }
}
