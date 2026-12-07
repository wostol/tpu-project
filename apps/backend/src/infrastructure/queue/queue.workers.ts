/**
 * QueueWorkersService — запуск bullmq-воркеров (consumer, I-002).
 *
 * Воркеры поднимаются ТОЛЬКО когда Redis включён (REDIS_URL). Без
 * Redis класс — пустышка: dev-среда без Docker не пытается соединяться.
 *
 * Что делает:
 *   1. Worker на каждую очередь (notifications / exports /
 *      scheduled-jobs) с обработчиками из процессоров.
 *   2. Регистрирует повторяющиеся cron-джобы (upsertJobs — можно
 *      перезапускать, дубликатов не будет).
 *
 * Producer — QueueService. HTTP-часть (ассинхронный экспорт,
 * отправка уведомлений из NotificationHandler) подключается одной
 * строкой: `await this.queues.sendNotification({...})`.
 */
import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Queue, Worker, type Job } from "bullmq";
import type Redis from "ioredis";
import { REDIS_CLIENT } from "../cache/redis.tokens";
import { QueueService } from "./queue.service";
import { NotificationsProcessor } from "./notifications.processor";
import { ExportsProcessor } from "./exports.processor";
import { ScheduledJobsProcessor } from "./scheduled-jobs.processor";
import { QUEUE_NAMES, SCHEDULED_JOBS } from "./queue.constants";

const CONNECTION_OPTS = {
  maxRetriesPerRequest: null,
  enableOfflineQueue: false,
};

@Injectable()
export class QueueWorkersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(QueueWorkersService.name);
  private workers: Worker[] = [];
  private cronQueues: Queue[] = [];

  constructor(
    private readonly config: ConfigService,
    private readonly queues: QueueService,
    private readonly notificationsProcessor: NotificationsProcessor,
    private readonly exportsProcessor: ExportsProcessor,
    private readonly scheduledJobsProcessor: ScheduledJobsProcessor,
    @Inject(REDIS_CLIENT) private readonly redis: Redis | null,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.redis) {
      this.logger.log(
        "REDIS_URL не задан — воркеры очередей не запускаются (in-process fallback).",
      );
      return;
    }
    const url = this.config.get<string>("redis.url")!;

    // --- Воркеры (consumers) -------------------------------------------
    this.workers = [
      new Worker(
        QUEUE_NAMES.NOTIFICATIONS,
        async (job: Job) => this.notificationsProcessor.handleSend(job.data),
        { connection: { url, ...CONNECTION_OPTS }, concurrency: 5 },
      ),
      new Worker(
        QUEUE_NAMES.EXPORTS,
        async (job: Job) => this.exportsProcessor.handleGenerate(job.data),
        { connection: { url, ...CONNECTION_OPTS }, concurrency: 1 },
      ),
      new Worker(
        QUEUE_NAMES.SCHEDULED_JOBS,
        async (job: Job) => this.routeScheduled(job.name, job.data),
        { connection: { url, ...CONNECTION_OPTS }, concurrency: 1 },
      ),
    ];

    // --- Повторяющиеся cron-джобы (upsert — идемпотентно) --------------
    const cronQueue = new Queue(QUEUE_NAMES.SCHEDULED_JOBS, {
      connection: { url, ...CONNECTION_OPTS },
    });
    this.cronQueues = [cronQueue];
    await cronQueue.upsertJobScheduler(
      SCHEDULED_JOBS.ORDERS_AUTO_COMPLETE.id,
      { pattern: SCHEDULED_JOBS.ORDERS_AUTO_COMPLETE.cron },
      { data: {} },
    );
    await cronQueue.upsertJobScheduler(
      SCHEDULED_JOBS.EVENT_REMINDERS.id,
      { pattern: SCHEDULED_JOBS.EVENT_REMINDERS.cron },
      { data: {} },
    );

    const names = this.workers.map((w) => w.name).join(", ");
    this.logger.log(`Очереди запущены: ${names} + cron-джобы`);
  }

  private async routeScheduled(jobName: string, _data: unknown): Promise<unknown> {
    switch (jobName) {
      case SCHEDULED_JOBS.ORDERS_AUTO_COMPLETE.id:
        return this.scheduledJobsProcessor.handleOrdersAutoComplete();
      case SCHEDULED_JOBS.EVENT_REMINDERS.id:
        return this.scheduledJobsProcessor.handleEventReminders();
      default:
        this.logger.warn(`Неизвестная cron-задача: ${jobName}`);
        return null;
    }
  }

  /** Список воркеров для метрик (глубина очередей, I-007). */
  listWorkers(): Worker[] {
    return this.workers;
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.all([
      ...this.workers.map((w) => w.close()),
      ...this.cronQueues.map((q) => q.close()),
    ]);
    this.workers = [];
    this.cronQueues = [];
  }
}
