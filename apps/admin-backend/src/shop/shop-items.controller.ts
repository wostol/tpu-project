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
import { ShopItemsService } from './shop-items.service'
import { CreateShopItemDto } from './dto/create-shop-item.dto'
import { UpdateShopItemDto } from './dto/update-shop-item.dto'
import { Roles } from '../common/decorators/roles.decorator'

/**
 * ShopItemsController — управление товарами магазина (мерч).
 * Все эндпоинты требуют role=ADMIN.
 */
@ApiTags('shop-items')
@Controller('shop-items')
@Roles('ADMIN')
export class ShopItemsController {
  constructor(private readonly items: ShopItemsService) {}

  @Get()
  @ApiOperation({ summary: 'Список товаров' })
  list() {
    return this.items.list()
  }

  @Get(':id')
  @ApiOperation({ summary: 'Товар по id' })
  getById(@Param('id', ParseIntPipe) id: number) {
    return this.items.getById(id)
  }

  @Post()
  @ApiOperation({ summary: 'Создать товар' })
  create(@Body() dto: CreateShopItemDto) {
    return this.items.create(dto)
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Обновить товар' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateShopItemDto,
  ) {
    return this.items.update(id, dto)
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить товар' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.items.delete(id)
  }
}
