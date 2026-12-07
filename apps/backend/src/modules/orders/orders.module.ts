import { Module } from "@nestjs/common";
import { OrdersController } from "./orders.controller";
import { TransitionOrderUseCase } from "../../application/use-cases/shop/transition-order.use-case";
import { OrderCompletionScheduler } from "../../infrastructure/scheduling/order-completion.scheduler";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";
import { EventBusModule } from "../../infrastructure/events/event-bus.module";
import { AuthModule } from "../auth/auth.module";
import { ShopModule } from "../shop/shop.module";

/**
 * OrdersModule — HTTP-модуль заказов (B-031).
 *
 * B-020: state machine жизненного цикла заказа + авто-завершение
 * picked_up → completed через 24 часа (OrderCompletionScheduler).
 */
@Module({
  imports: [RepositoriesModule, EventBusModule, AuthModule, ShopModule],
  controllers: [OrdersController],
  providers: [TransitionOrderUseCase, OrderCompletionScheduler],
  exports: [TransitionOrderUseCase],
})
export class OrdersModule {}
