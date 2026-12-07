import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseIntPipe,
  UseGuards,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import { CreateOrderDto } from "./dto/create-order.dto";
import { CreateOrderUseCase } from "../../application/use-cases/shop/create-order.use-case";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import { OrderMapper } from "./order-mapper";
import { Inject } from "@nestjs/common";
import {
  SHOP_ITEMS_REPOSITORY,
  type ShopItemsRepositoryPort,
} from "../../application/ports/repository-tokens";

/**
 * ShopController — HTTP-слой магазина (B-027: тонкий контроллер).
 *
 *   GET  /api/shop           — каталог (B-021: + stock, категория)
 *   GET  /api/shop/:id       — товар
 *   POST /api/shop/checkout  — заказ (B-020: pending, B-021: stock/скидка)
 */
@ApiTags("shop")
@ApiBearerAuth()
@Controller("shop")
export class ShopController {
  constructor(
    private readonly createOrder: CreateOrderUseCase,
    private readonly orderMapper: OrderMapper,
    @Inject(SHOP_ITEMS_REPOSITORY)
    private readonly shopItems: ShopItemsRepositoryPort,
  ) {}

  @Get()
  @Public()
  @ApiOperation({ summary: "Список товаров (stock + категория)" })
  getAll() {
    return this.shopItems.findAll();
  }

  @Get(":id")
  @Public()
  getById(@Param("id", ParseIntPipe) id: number) {
    return this.shopItems.findById(id);
  }

  /**
   * B-020 + B-021: заказ создаётся в pending, остатки декрементируются,
   * «Платиновому льву» — скидка 10% на услуги ФОЦ. Списание баллов —
   * через UserAggregate (инвариант «не в минус»).
   */
  @Post("checkout")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Оформление заказа со списанием баллов" })
  async checkout(
    @CurrentUser("id") userId: string,
    @Body() dto: CreateOrderDto,
  ) {
    const order = await this.createOrder.execute(userId, dto.items);
    return this.orderMapper.toDetail(order);
  }
}
