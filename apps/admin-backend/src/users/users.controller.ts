import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common'
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger'
import { UsersService } from './users.service'
import { CreateUserDto } from './dto/create-user.dto'
import { UpdateUserDto } from './dto/update-user.dto'
import { AdjustPointsDto } from './dto/adjust-points.dto'
import { Roles } from '../common/decorators/roles.decorator'
import { CurrentUser } from '../common/decorators/current-user.decorator'
import type { AuthUser } from '../common/interfaces/auth-user.interface'

/**
 * UsersController — управление пользователями.
 * Все эндпоинты требуют role=ADMIN (через глобальный RolesGuard + @Roles).
 *
 * Endpoints:
 *   GET    /api/users           — список пользователей
 *   GET    /api/users/:id       — один пользователь
 *   POST   /api/users           — создать (с хешированием пароля)
 *   PATCH  /api/users/:id       — обновить (role, points, и т.д.)
 *   DELETE /api/users/:id       — удалить
 *   POST   /api/users/:id/points — начислить/списать баллы
 */
@ApiTags('users')
@Controller('users')
@Roles('ADMIN')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Список всех пользователей' })
  list() {
    return this.users.list()
  }

  @Get(':id')
  @ApiOperation({ summary: 'Пользователь по id' })
  @ApiResponse({ status: 404, description: 'Не найден' })
  getById(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.getById(id)
  }

  @Post()
  @ApiOperation({ summary: 'Создать пользователя (хеширует пароль)' })
  @ApiResponse({ status: 400, description: 'Email уже занят' })
  create(@Body() dto: CreateUserDto) {
    return this.users.create(dto)
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Обновить пользователя' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    return this.users.update(id, dto)
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить пользователя' })
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.delete(id)
  }

  @Post(':id/points')
  @ApiOperation({ summary: 'Начислить/списать баллы {delta, reason}' })
  adjustPoints(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustPointsDto,
    @CurrentUser() admin: AuthUser,
  ) {
    return this.users.adjustPoints(id, dto.delta, dto.reason, admin)
  }
}
