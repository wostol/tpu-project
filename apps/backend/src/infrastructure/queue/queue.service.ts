/**
 * QueueService — API постановки задач в BullMQ (I-002).
 *
 * «Почва» без Redis: все методы безопасны при REDIS_URL пустом —
 * задача НЕ ставится, пишется warning. Когда Redis поднимут
 * (`docker compose -f docker/docker-compose.dev.yml up -d redis` +
 * REDIS_URL в .env) — джобы начинают реально ходить, код вызовов
 * не меняется.
 *
 * Использование из use case / handler:
 *
 *   constructor(private readonly queue: QueueService) {}
 *   ...
 *   // Вместо прямой отправки email прямо в HTTP-запросе:
 *   await this.queue.sendNotification({
 *     userId: user.id, title: "Баллы начислены",
 *     body: `+${points} за «${event.title}»`, channels: ["in-app"],
 *   });
 *
 *   // Вместо синхронной генерации Excel в контроллере:
 *   const { jobId } = await this.queue.generateExport({
 *     requestedBy: user.id, reportType: "phys-ed-bonus", params,
 *   });
 *
 * Обработчики — в queue.workers.ts (QueueWorkersService).
 */
import { Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Queue } from "bullmq";
import type Redis from "ioredis";
import {
  QUEUE_NAMES,
  type GenerateExportJob,
  type SendNotificationJob,
} from "./queue.constants";
import { NotificationsProcessor } from "./notifications.processor";

const REDIS_CONNECTION_OPTS = {
  // maxRetriesPerRequest: null — обязательно для bullmq (иначе джобы
  // валятся с UserDefinedError при колебаниях соединения).
  maxRetriesPerRequest: null,
  // Не держим процесс живым из-за Redis-клиента очередей.
  enableOfflineQueue: false,
};

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);
  private queues: Map<string, Queue> | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly notificationsProcessor: NotificationsProcessor,
  ) {}

  /** true — Redis включен, очереди работают (для /api/metrics). */
  get enabled(): boolean {
    return Boolean(this.config.get<string>("redis.url"));
  }

  /** Ленивая инициализация: очереди создаются при первом обращении. */
  private getQueue(name: string): Queue | null {
    if (!this.enabled) return null;
    if (this.queues === null) this.queues = new Map();
    let queue = this.queues.get(name);
    if (!queue) {
      queue = new Queue(name, {
        connection: {
          url: this.config.get<string>("redis.url")!,
          ...REDIS_CONNECTION_OPTS,
        },
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: "exponential", delay: 2000 },
          removeOnComplete: { count: 100 },
          removeOnFail: { count: 500 },
        },
      });
      this.queues.set(name, queue);
    }
    return queue;
  }

  /** Список инстансов для снятия метрик (глубина очередей, I-007). */
  listQueues(): Queue[] {
    if (!this.queues) return [];
    return [...this.queues.values()];
  }

  /**
   * Поставить задачу отправки уведомления (notifications).
   *
   * Р4 (B-203): без Redis (dev) джоба выполняется ИНЛАЙН через тот же
   * NotificationsProcessor, что и в воркере — письма по шаблонам уходят
   * в лог/SMTP и в разработке (DoD Р4), код вызовов не меняется.
   */
  async sendNotification(job: SendNotificationJob): Promise<string | null> {
    if (!this.enabled) {
      try {
        await this.notificationsProcessor.handleSend(job);
      } catch (err) {
        // Изоляция: доставка письма не роняет бизнес-операцию (dev/inline).
        this.logger.error(
          `inline sendNotification failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      return null;
    }
    return this.enqueue(QUEUE_NAMES.NOTIFICATIONS, "send", job);
  }

  /** Поставить задачу генерации отчёта (exports). */
  async generateExport(job: GenerateExportJob): Promise<string | null> {
    return this.enqueue(QUEUE_NAMES.EXPORTS, "generate", job);
  }

  private async enqueue(
    queueName: string,
    jobName: string,
    data: unknown,
  ): Promise<string | null> {
    const queue = this.getQueue(queueName);
    if (!queue) {
      this.logger.warn(
        `REDIS_URL не задан — задача ${queueName}/${jobName} выполнена бы "в лоб" (почва для Фазы 3).`,
      );
      return null;
    }
    try {
      const { id } = await queue.add(jobName, data);
      return id ?? null;
    } catch (err) {
      // Очередь — не критичный путь: логируем и продолжаем.
      this.logger.error(
        `enqueue ${queueName}/${jobName} failed: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      return null;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.queues) return;
    await Promise.all([...this.queues.values()].map((q) => q.close()));
    this.queues = null;
  }
}
