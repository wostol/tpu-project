import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common'
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger'
import { EventsService } from './events.service'
import { CreateEventDto } from './dto/create-event.dto'
import { UpdateEventDto } from './dto/update-event.dto'
import { MarkAttendanceDto } from './dto/mark-attendance.dto'
import { Roles } from '../common/decorators/roles.decorator'

/**
 * EventsController — управление мероприятиями.
 * Все эндпоинты требуют role=ADMIN.
 *
 * Endpoints:
 *   GET    /api/events                       — список
 *   GET    /api/events/:id                   — детали
 *   POST   /api/events                       — создать
 *   PATCH  /api/events/:id                   — обновить
 *   DELETE /api/events/:id                   — удалить
 *   POST   /api/events/:id/publish           — опубликовать (status=published)
 *   POST   /api/events/:id/unpublish         — снять (status=draft)
 *   GET    /api/events/:id/registrations     — список регистраций
 *   POST   /api/events/:id/attendance        — отметить посещаемость {registrationIds}
 */
@ApiTags('events')
@Controller('events')
@Roles('ADMIN')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  @ApiOperation({ summary: 'Список мероприятий (с count регистраций)' })
  list() {
    return this.events.list()
  }

  @Get(':id')
  @ApiOperation({ summary: 'Детали мероприятия' })
  @ApiResponse({ status: 404, description: 'Не найдено' })
  getById(@Param('id', ParseIntPipe) id: number) {
    return this.events.getById(id)
  }

  @Post()
  @ApiOperation({ summary: 'Создать мероприятие' })
  create(@Body() dto: CreateEventDto) {
    return this.events.create(dto)
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Обновить мероприятие' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateEventDto,
  ) {
    return this.events.update(id, dto)
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить мероприятие' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.events.delete(id)
  }

  @Post(':id/publish')
  @ApiOperation({ summary: 'Опубликовать (status=published)' })
  publish(@Param('id', ParseIntPipe) id: number) {
    return this.events.setStatus(id, 'published')
  }

  @Post(':id/unpublish')
  @ApiOperation({ summary: 'Снять с публикации (status=draft)' })
  unpublish(@Param('id', ParseIntPipe) id: number) {
    return this.events.setStatus(id, 'draft')
  }

  @Get(':id/registrations')
  @ApiOperation({ summary: 'Список регистраций на мероприятие' })
  listRegistrations(@Param('id', ParseIntPipe) id: number) {
    return this.events.listRegistrations(id)
  }

  @Post(':id/attendance')
  @ApiOperation({ summary: 'Отметить посещаемость, начислить баллы' })
  markAttendance(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: MarkAttendanceDto,
  ) {
    return this.events.markAttendance(id, dto.registrationIds)
  }
}
