/**
 * QueueModule — BullMQ-инфраструктура (I-002, Фаза 3).
 *
 * Global-модуль: QueueService доступен в любом модуле без импортов
 * (аналогично RedisModule). Воркеры стартуют только при REDIS_URL.
 *
 * Импортирует OrdersModule (TransitionOrderUseCase для cron-задачи
 * авто-завершения) и ReportsModule (Excel для очереди exports).
 */
import { Global, Module } from "@nestjs/common";
import { QueueService } from "./queue.service";
import { QueueWorkersService } from "./queue.workers";
import { NotificationsProcessor } from "./notifications.processor";
import { ExportsProcessor } from "./exports.processor";
import { ScheduledJobsProcessor } from "./scheduled-jobs.processor";
import { RedisModule } from "../cache/redis.module";
import { RepositoriesModule } from "../persistence/prisma/repositories.module";
import { OrdersModule } from "../../modules/orders/orders.module";
import { ReportsModule } from "../../modules/reports/reports.module";

@Global()
@Module({
  imports: [RedisModule, RepositoriesModule, OrdersModule, ReportsModule],
  providers: [
    QueueService,
    QueueWorkersService,
    NotificationsProcessor,
    ExportsProcessor,
    ScheduledJobsProcessor,
  ],
  exports: [QueueService, QueueWorkersService],
})
export class QueueModule {}
