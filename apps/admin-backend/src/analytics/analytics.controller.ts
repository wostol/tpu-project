import { Controller, Get, Query } from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { AnalyticsService } from './analytics.service'
import { Roles } from '../common/decorators/roles.decorator'

/**
 * AnalyticsController — сводная статистика для админ-дашборда.
 * Все эндпоинты требуют role=ADMIN.
 *
 * Endpoints:
 *   GET /api/stats                  — общая сводка
 *   GET /api/stats/users?limit=10   — топ пользователей по баллам
 *   GET /api/stats/events           — мероприятия с count регистраций
 *   GET /api/stats/recent?days=7    — активность за последние N дней
 */
@ApiTags('stats')
@Controller('stats')
@Roles('ADMIN')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  @ApiOperation({ summary: 'Сводная статистика по всей системе' })
  overview() {
    return this.analytics.overview()
  }

  @Get('users')
  @ApiOperation({ summary: 'Топ-N пользователей по баллам' })
  topUsers(@Query('limit') limit?: string) {
    const n = limit ? parseInt(limit, 10) : 10
    return this.analytics.topUsers(Number.isNaN(n) ? 10 : n)
  }

  @Get('events')
  @ApiOperation({ summary: 'Мероприятия с count регистраций' })
  eventsSummary() {
    return this.analytics.eventsSummary()
  }

  @Get('recent')
  @ApiOperation({ summary: 'Активность за последние N дней' })
  recent(@Query('days') days?: string) {
    const n = days ? parseInt(days, 10) : 7
    return this.analytics.recent(Number.isNaN(n) ? 7 : n)
  }
}
