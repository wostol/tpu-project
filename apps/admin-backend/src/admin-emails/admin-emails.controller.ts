import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
} from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { AdminEmailsService } from './admin-emails.service'
import { CreateAdminEmailDto } from './dto/create-admin-email.dto'
import { Roles } from '../common/decorators/roles.decorator'
import { CurrentUser } from '../common/decorators/current-user.decorator'
import type { AuthUser } from '../common/interfaces/auth-user.interface'

/**
 * AdminEmailsController — управление whitelist админов.
 *
 * Все эндпоинты требуют role=ADMIN: JwtAuthGuard + RolesGuard
 * зарегистрированы глобально через APP_GUARD, поэтому @Roles('ADMIN')
 * на классе достаточно — @UseGuards не нужен.
 *
 * Endpoints:
 *   GET    /api/admin-emails           — список email whitelist
 *   POST   /api/admin-emails           — добавить email в whitelist
 *   DELETE /api/admin-emails/:email    — убрать email из whitelist
 *
 * Примечание по DELETE: email передаётся URL-параметром (URL-encoded).
 * encodeURIComponent('new@tpu.ru') → 'new%40tpu.ru' — валидный сегмент пути.
 * NestJS автоматически декодирует @Param, дополнительно decodeURIComponent
 * не требуется.
 */
@ApiTags('admin-emails')
@Controller('admin-emails')
@Roles('ADMIN')
export class AdminEmailsController {
  constructor(private readonly service: AdminEmailsService) {}

  @Get()
  @ApiOperation({ summary: 'Список email, которым разрешён вход в админку' })
  list() {
    return this.service.list()
  }

  @Post()
  @ApiOperation({ summary: 'Добавить email в whitelist админов' })
  @ApiResponse({ status: 201, description: 'Email добавлен' })
  @ApiResponse({ status: 400, description: 'Email уже есть или домен не @tpu.ru' })
  add(@Body() dto: CreateAdminEmailDto, @CurrentUser() user: AuthUser) {
    return this.service.add(dto.email, user.id)
  }

  @Delete(':email')
  @ApiOperation({ summary: 'Убрать email из whitelist админов' })
  @ApiResponse({ status: 200, description: 'Email удалён из whitelist' })
  @ApiResponse({ status: 404, description: 'Email не найден в whitelist' })
  remove(@Param('email') email: string) {
    return this.service.remove(email)
  }
}
