/**
 * RedisModule — «почва» для Фазы 3, I-001 (ТЗ SR.01.01).
 *
 * Подключает Redis, когда задан REDIS_URL; без него — всё работает
 * на in-memory fallback (Map), чтобы локальная разработка без Docker
 * не ломалась. Никаких изменений в бизнес-коде не требуется:
 *   1. `docker compose -f docker/docker-compose.dev.yml up -d redis`
 *   2. REDIS_URL=redis://localhost:6379 в apps/backend/.env
 *   3. Перезапуск бэкенда — кеш и blacklist переезжают в Redis.
 *
 * Предоставляет:
 *   - REDIS_CLIENT (опциональный ioredis, null если Redis не настроен)
 *   - REDIS_ENABLED (флаг для условной инициализации BullMQ и т.п.)
 *   - RedisCacheService — get/set/del/wrap c TTL (для HttpCacheInterceptor)
 *   - TokenBlacklistService — отзыв access-токенов при logout
 *
 * В Фазе 3 сюда же переедут: rate limiting counters (ThrottlerStorage),
 * BullMQ-подключение (см. src/infrastructure/queue/queue.module.ts).
 */
import { Global, Module, Provider } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import Redis from "ioredis";
import { REDIS_CLIENT, REDIS_ENABLED } from "./redis.tokens";
import { RedisCacheService } from "./redis-cache.service";
import { TokenBlacklistService } from "./token-blacklist.service";

export { REDIS_CLIENT, REDIS_ENABLED } from "./redis.tokens";

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: REDIS_ENABLED,
      useFactory: (config: ConfigService) =>
        Boolean(config.get<string>("redis.url")),
      inject: [ConfigService],
    },
    redisClientProvider(),
    RedisCacheService,
    TokenBlacklistService,
  ],
  exports: [REDIS_CLIENT, REDIS_ENABLED, RedisCacheService, TokenBlacklistService],
})
export class RedisModule {}

/**
 * Асинхронный провайдер Redis-клиента: null, если REDIS_URL не задан.
 * Приложение стартует всегда; при недоступном Redis сервисы деградируют
 * на in-memory fallback (см. redis-cache.service.ts).
 */
function redisClientProvider(): Provider {
  return {
    provide: REDIS_CLIENT,
    useFactory: (config: ConfigService): Redis | null => {
      const url = config.get<string>("redis.url") ?? "";
      if (!url) return null;
      const client = new Redis(url, {
        maxRetriesPerRequest: 2,
        enableOfflineQueue: false,
      });
      client.on("error", (err: Error) => {
        // Логируем, но не роняем приложение: сервисы уйдут в fallback.
        // eslint-disable-next-line no-console
        console.warn(`[Redis] connection error: ${err.message}`);
      });
      return client;
    },
    inject: [ConfigService],
  };
}
