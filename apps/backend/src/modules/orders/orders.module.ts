import { Module } from "@nestjs/common";
import { OrdersController } from "./orders.controller";
import { TransitionOrderUseCase } from "../../application/use-cases/shop/transition-order.use-case";
import { SendPickupReminderUseCase } from "../../application/use-cases/shop/send-pickup-reminder.use-case";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";
import { EventBusModule } from "../../infrastructure/events/event-bus.module";
import { AuthModule } from "../auth/auth.module";
import { ShopModule } from "../shop/shop.module";

/**
 * OrdersModule — HTTP-модуль заказов (B-031).
 *
 * B-020: state machine — 5 статусов (вопрос 5 аудита). Авто-завершение
 * (OrderCompletionScheduler) удалено вместе со статусом picked_up: выдача
 * фиксируется в момент передачи «из рук в руки» по коду получения (вопрос 2).
 * Р4 (B-203/D19): напоминание о выдаче — SendPickupReminderUseCase.
 */
@Module({
  imports: [RepositoriesModule, EventBusModule, AuthModule, ShopModule],
  controllers: [OrdersController],
  providers: [TransitionOrderUseCase, SendPickupReminderUseCase],
  exports: [TransitionOrderUseCase],
})
export class OrdersModule {}
