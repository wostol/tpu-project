import { Controller, Get, UseGuards } from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiBearerAuth,
  ApiResponse,
} from "@nestjs/swagger";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/interfaces/auth-user.interface";
import { UsersService } from "./users.service";

/**
 * UsersController — HTTP-слой пользователей (B-031: modules/).
 *
 *   GET /api/users   — проверка аутентификации (apiClient.checkAuthAndRefresh)
 *   GET /api/user/me — профиль текущего пользователя с registeredEvents
 *
 * ВАЖНО: /users — auth-чек, /user/me — профиль (историческая
 * совместимость с фронтовым apiClient).
 */
@ApiTags("users")
@ApiBearerAuth()
@Controller()
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /** Auth-чек: фронт вызывает чтобы понять, валидна ли сессия. */
  @Get("users")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Проверка аутентификации" })
  @ApiResponse({ status: 200, description: "Авторизован" })
  @ApiResponse({ status: 401, description: "Не авторизован" })
  async checkAuth(@CurrentUser() user: AuthUser) {
    return this.usersService.findById(user.id);
  }

  /** Полный профиль с registeredEvents — для личного кабинета. */
  @Get("user/me")
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: "Профиль текущего пользователя" })
  async getMe(@CurrentUser() user: AuthUser) {
    return this.usersService.getCurrentUser(user.id);
  }
}
