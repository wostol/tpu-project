/**
 * MetricsService — Prometheus-метрики (I-007, ТЗ SR.01.01/RD.04.00).
 *
 * Экспонирует:
 *   - стандартные process-метрики prom-client (CPU, память, event loop)
 *   - http_requests_total{route,method,status} — RPS по роутам
 *   - http_request_duration_seconds{route,method} — p95 latency
 *   - app_queue_depth{queue} — глубина очередей BullMQ
 *   - app_cache_mode{mode} — redis|memory (I-001)
 *   - app_storage_mode{mode} — s3|local (I-003)
 *
 * Снимается Prometheus'ом с GET /api/metrics (см.
 * docker/monitoring/prometheus.yml), дашборд — Grafana
 * (docker/monitoring/grafana/provisioning).
 */
import { Injectable, OnModuleInit } from "@nestjs/common";
import {
  collectDefaultMetrics,
  Counter,
  Gauge,
  Histogram,
  Registry,
} from "prom-client";
import { RedisCacheService } from "../cache/redis-cache.service";
import { QueueService } from "../queue/queue.service";
import { TokenBlacklistService } from "../cache/token-blacklist.service";

/** Нормализация пути: /api/events/42 → /api/events/:id (меньше кардинальности). */
export function normalizeRoute(path: string | undefined): string {
  if (!path) return "unknown";
  return path
    .split("?")[0]
    .replace(/\d+/g, ":id")
    .slice(0, 100);
}

@Injectable()
export class MetricsService implements OnModuleInit {
  readonly registry = new Registry();

  httpRequestsTotal!: Counter<string>;
  httpDuration!: Histogram<string>;
  queueDepth!: Gauge<string>;
  cacheMode!: Gauge<string>;
  storageMode!: Gauge<string>;

  constructor(
    private readonly cache: RedisCacheService,
    private readonly blacklist: TokenBlacklistService,
    private readonly queues: QueueService,
  ) {}

  onModuleInit(): void {
    collectDefaultMetrics({ register: this.registry, prefix: "node_" });

    this.httpRequestsTotal = new Counter({
      name: "http_requests_total",
      help: "HTTP-запросы по роутам",
      labelNames: ["route", "method", "status"],
      registers: [this.registry],
    });

    this.httpDuration = new Histogram({
      name: "http_request_duration_seconds",
      help: "Длительность HTTP-запросов",
      labelNames: ["route", "method"],
      buckets: [0.005, 0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
      registers: [this.registry],
    });

    this.queueDepth = new Gauge({
      name: "app_queue_depth",
      help: "Глубина очередей BullMQ (I-002)",
      labelNames: ["queue"],
      registers: [this.registry],
    });

    this.cacheMode = new Gauge({
      name: "app_cache_mode",
      help: "Режим кеша: 1=redis, 0=memory (I-001)",
      labelNames: ["mode"],
      registers: [this.registry],
    });
    this.cacheMode.set(
      { mode: this.cache.isRedis ? "redis" : "memory" },
      1,
    );

    this.storageMode = new Gauge({
      name: "app_storage_mode",
      help: "Режим хранилища файлов: s3 или local (I-003)",
      labelNames: ["mode"],
      registers: [this.registry],
    });
    this.storageMode.set({ mode: "local" }, 1); // обновится из контроллера

    // Очереди и blacklist — периодическое обновление (гейдж из внешних
    // систем нельзя снимать лениво, поэтому тикаем раз в 15 сек).
    this.startCollectors();
  }

  private startCollectors(): void {
    const tick = async () => {
      try {
        for (const queue of this.queues.listQueues()) {
          const counts = await queue.getJobCounts(
            "waiting",
            "active",
            "delayed",
          );
          const total =
            (counts.waiting ?? 0) + (counts.active ?? 0) + (counts.delayed ?? 0);
          this.queueDepth.set({ queue: queue.name }, total);
        }
      } catch {
        /* Redis недоступен — метрика просто не обновится */
      }
    };
    tick();
    const timer = setInterval(tick, 15_000);
    timer.unref?.();
  }

  /** Дашборд в Grafana: promQL «rate(http_requests_total[1m])». */
  async render(): Promise<string> {
    return this.registry.metrics();
  }

  /** Для storage-режима (вызывается StorageModule'ом через контроллер). */
  setStorageMode(mode: "s3" | "local"): void {
    this.storageMode.set({ mode }, 1);
  }

  get blacklistRedis(): boolean {
    return this.blacklist.isRedis;
  }
}
