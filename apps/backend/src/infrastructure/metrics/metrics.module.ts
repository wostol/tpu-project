/**
 * MetricsModule — мониторинг (I-007): prom-client + /api/metrics.
 *
 * Global-модуль. MetricsInterceptor вешается глобально через
 * APP_INTERCEPTOR (в metrics.module.ts ниже), поэтому контроллеры
 * менять не нужно.
 *
 * Стек целиком: Prometheus с scrape-конфигом
 * (docker/monitoring/prometheus.yml) + Grafana с провижинингом
 * (docker/monitoring/grafana/provisioning/) поднимаются командой:
 *   docker compose -f docker/docker-compose.dev.yml up -d prometheus grafana
 */
import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { RedisModule } from "../cache/redis.module";
import { QueueModule } from "../queue/queue.module";
import { MetricsService } from "./metrics.service";
import { MetricsInterceptor } from "./metrics.interceptor";
import { MetricsController } from "./metrics.controller";

@Module({
  imports: [RedisModule, QueueModule],
  controllers: [MetricsController],
  providers: [
    MetricsService,
    { provide: APP_INTERCEPTOR, useClass: MetricsInterceptor },
  ],
  exports: [MetricsService],
})
export class MetricsModule {}
