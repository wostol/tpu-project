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
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { LevelsService } from './levels.service'
import { CreateLevelDto } from './dto/create-level.dto'
import { UpdateLevelDto } from './dto/update-level.dto'
import { Roles } from '../common/decorators/roles.decorator'

/**
 * LevelsController — справочник уровней Lion.
 * Все эндпоинты требуют role=ADMIN.
 *
 * Endpoints:
 *   GET    /api/levels        — список (отсортирован по minPoints)
 *   GET    /api/levels/:id    — один уровень
 *   POST   /api/levels        — создать
 *   PATCH  /api/levels/:id    — обновить
 *   DELETE /api/levels/:id    — удалить
 */
@ApiTags('levels')
@Controller('levels')
@Roles('ADMIN')
export class LevelsController {
  constructor(private readonly levels: LevelsService) {}

  @Get()
  @ApiOperation({ summary: 'Список уровней Lion' })
  list() {
    return this.levels.list()
  }

  @Get(':id')
  @ApiOperation({ summary: 'Уровень по id' })
  getById(@Param('id', ParseIntPipe) id: number) {
    return this.levels.getById(id)
  }

  @Post()
  @ApiOperation({ summary: 'Создать уровень' })
  create(@Body() dto: CreateLevelDto) {
    return this.levels.create(dto)
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Обновить уровень' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateLevelDto,
  ) {
    return this.levels.update(id, dto)
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить уровень' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.levels.delete(id)
  }
}
