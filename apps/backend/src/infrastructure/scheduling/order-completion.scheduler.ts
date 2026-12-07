import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Inject, Logger } from "@nestjs/common";
import { TransitionOrderUseCase } from "../../application/use-cases/shop/transition-order.use-case";
import {
  ORDERS_REPOSITORY,
  type OrdersRepositoryPort,
} from "../../application/ports/repository-tokens";

/**
 * OrderCompletionScheduler — авто-завершение заказов (B-020).
 *
 * Дорожная карта: «Автоматический cron через 24 часа после picked_up →
 * completed». BullMQ scheduled-jobs появятся в Фазе 3 (I-002) — до этого
 * лёгкий in-process планировщик: раз в 10 минут находит заказы в
 * picked_up старше 24 часов и завершает их через TransitionOrderUseCase
 * (тот же state machine, что и ручной перевод).
 */
@Injectable()
export class OrderCompletionScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderCompletionScheduler.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepositoryPort,
    private readonly transitionOrder: TransitionOrderUseCase,
  ) {}

  onModuleInit(): void {
    const interval = 10 * 60 * 1000; // раз в 10 минут
    this.timer = setInterval(() => {
      this.completeStaleOrders().catch((err) =>
        this.logger.error(
          `Auto-complete failed: ${err instanceof Error ? err.message : String(err)}`,
        ),
      );
    }, interval);
    // Не держать event loop при завершении приложения.
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async completeStaleOrders(): Promise<number> {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const stale = await this.orders.findStalePickedUp(cutoff);
    let completed = 0;
    for (const order of stale) {
      try {
        await this.transitionOrder.execute(order.id, "completed");
        completed++;
      } catch (err) {
        this.logger.error(
          `Order #${order.id} auto-complete failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    if (completed > 0) {
      this.logger.log(
        `Авто-завершено заказов (24ч после выдачи): ${completed}`,
      );
    }
    return completed;
  }
}
