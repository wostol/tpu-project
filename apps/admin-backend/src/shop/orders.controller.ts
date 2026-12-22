import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
} from '@nestjs/common'
import { ApiTags, ApiOperation } from '@nestjs/swagger'
import { OrdersService } from './orders.service'
import { UpdateOrderDto } from './dto/update-order.dto'
import { Roles } from '../common/decorators/roles.decorator'

/**
 * OrdersController — управление заказами мерча.
 * Все эндпоинты требуют role=ADMIN.
 *
 * Endpoints:
 *   GET    /api/orders       — список (с JOIN по user и items)
 *   GET    /api/orders/:id   — детали заказа
 *   PATCH  /api/orders/:id   — обновить статус {status}
 *   DELETE /api/orders/:id   — удалить
 */
@ApiTags('orders')
@Controller('orders')
@Roles('ADMIN')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({ summary: 'Список заказов (с user и items)' })
  list() {
    return this.orders.list()
  }

  @Get(':id')
  @ApiOperation({ summary: 'Заказ по id' })
  getById(@Param('id', ParseIntPipe) id: number) {
    return this.orders.getById(id)
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Обновить статус заказа' })
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateOrderDto,
  ) {
    return this.orders.update(id, dto)
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Удалить заказ' })
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.orders.delete(id)
  }
}
