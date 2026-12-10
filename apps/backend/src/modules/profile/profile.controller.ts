import {
  Controller,
  Get,
  Query,
  UseGuards,
  Param,
  ParseIntPipe,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth } from "@nestjs/swagger";
import { ProfileService } from "./profile.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/interfaces/auth-user.interface";

/**
 * ProfileController — HTTP-слой профиля (B-031: modules/).
 *
 *   GET /api/profile/me            — профиль (B-016: physEdBonus, B-019: призы,
 *                                     B-031: achievements — только полученные,
 *                                     [{code, awardedAt}])
 *   GET /api/profile/achievements  — витрина достижений: весь справочник +
 *                                     achieved/awardedAt/progress (B-031)
 *   GET /api/profile/points        — история баллов (страница)
 *   GET /api/profile/orders        — мои заказы
 */
@ApiTags("profile")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("profile")
export class ProfileController {
  constructor(private profileService: ProfileService) {}

  @Get("orders")
  getOrders(@CurrentUser() user: AuthUser) {
    return this.profileService.getOrders(user.id);
  }

  @Get("orders/:id")
  getOrder(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.profileService.getOrderById(id, user.id);
  }

  @Get("points")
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
  getMe(@CurrentUser("id") userId: string) {
    return this.profileService.getMe(userId);
  }

  // B-031: витрина достижений — справочник витрины вынесен из /me в отдельный
  // эндпоинт (статичные данные не должны дублироваться в каждом ответе
  // профиля); вкладка «Достижения» грузит его лениво.
  @Get("achievements")
  getAchievementsShowcase(@CurrentUser("id") userId: string) {
    return this.profileService.getAchievementsShowcase(userId);
  }
}
