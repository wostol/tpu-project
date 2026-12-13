import { Module } from "@nestjs/common";
import { ShopController } from "./shop.controller";
import { ShopAdminController } from "./shop-admin.controller";
import { OrderMapper } from "./order-mapper";
import { PickupPointsService } from "./pickup-points.service";
import { CreateOrderUseCase } from "../../application/use-cases/shop/create-order.use-case";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";
import { EventBusModule } from "../../infrastructure/events/event-bus.module";
import { AuthModule } from "../auth/auth.module";

/**
 * ShopModule — HTTP-модуль магазина (B-031).
 *
 * B-020: заказы создаются в pending (state machine), B-021: остатки и
 * категория со скидкой «Платинового льва».
 */
@Module({
  imports: [RepositoriesModule, EventBusModule, AuthModule],
  controllers: [ShopController, ShopAdminController],
  providers: [OrderMapper, PickupPointsService, CreateOrderUseCase],
  exports: [OrderMapper],
})
export class ShopModule {}
