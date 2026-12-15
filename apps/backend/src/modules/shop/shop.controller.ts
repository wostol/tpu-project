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
import { PickupPointsService } from "./pickup-points.service";
import { Inject } from "@nestjs/common";
import {
  SHOP_ITEMS_REPOSITORY,
  type ShopItemsRepositoryPort,
} from "../../application/ports/repository-tokens";

/**
 * ShopController — HTTP-слой магазина (B-027: тонкий контроллер).
 *
 *   GET  /api/shop            — каталог (Э3: + варианты с размерами
 *                               и остатками; stock = SUM(variants))
 *   GET  /api/shop/:id        — товар
 *   GET  /api/shop/pickup-points — точки выдачи (Э5, D17 — выбор обязателен)
 *   POST /api/shop/checkout   — заказ (Э3: корзина ВАРИАНТОВ + точка
 *                               выдачи; Э5: номер, таймлайн, списание
 *                               баллов; B-021: скидка «Платинового льва»)
 */
@ApiTags("shop")
@ApiBearerAuth()
@Controller("shop")
export class ShopController {
  constructor(
    private readonly createOrder: CreateOrderUseCase,
    private readonly orderMapper: OrderMapper,
    private readonly pickupPoints: PickupPointsService,
    @Inject(SHOP_ITEMS_REPOSITORY)
    private readonly shopItems: ShopItemsRepositoryPort,
  ) {}

  @Get()
  @Public()
  @ApiOperation({ summary: "Список товаров (варианты + остатки + категория)" })
  getAll() {
    return this.shopItems.findAll();
  }

  @Get("pickup-points")
  @Public()
  @ApiOperation({ summary: "Активные точки выдачи (Э5: выбор при оформлении)" })
  getPickupPoints() {
    return this.pickupPoints.listActive();
  }

  @Get(":id")
  @ApiOperation({ summary: "Карточка товара с вариантами (D16)" })
  @Public()
  getById(@Param("id", ParseIntPipe) id: number) {
    return this.shopItems.findById(id);
  }

  /**
   * Э3 + Э5: корзина = пары (variantId, quantity); точка выдачи
   * обязательна (D17). Списание баллов — через UserAggregate,
   * остатки вариантов — атомарно; заказ получает номер и таймлайн.
   */
  @Post("checkout")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Оформление заказа (варианты + точка выдачи)" })
  async checkout(
    @CurrentUser("id") userId: string,
    @Body() dto: CreateOrderDto,
  ) {
    const order = await this.createOrder.execute(
      userId,
      dto.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
      dto.pickupPointId,
      dto.idempotencyKey,
    );
    return this.orderMapper.toDetail(order);
  }
}
