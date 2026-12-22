/**
 * RedisCacheService — кеш с TTL и деградацией (I-001).
 *
 * Работает в двух режимах:
 *   1. REDIS_URL задан  → все операции в Redis (живёт между рестартами,
 *      общается между инстансами, выдерживает объём продакшена).
 *   2. REDIS_URL пуст   → in-memory Map (один процесс, переживает до
 *      рестарта). Достаточно для dev без Docker.
 *
 * Используется HttpCacheInterceptor'ом для кеширования GET-ответов
 * (I-001: /api/events, /api/levels, /api/shop, TTL 60 сек).
 *
 * API:
 *   get<T>(key)             — значение или null
 *   set(key, value, ttlSec) — записать с TTL (по умолчанию 60 сек)
 *   del(key)                — удалить (при инвалидации данных)
 *   delByPrefix(prefix)     — массовая инвалидация («events:*»)
 *   wrap<T>(key, ttl, fn)   — «верни из кеша, иначе вычисли и закешируй»
 */
import { Inject, Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import type Redis from "ioredis";
import { REDIS_CLIENT } from "./redis.tokens";

/** TTL по умолчанию — 60 секунд (столько живёт кеш GET /events и др.). */
export const DEFAULT_CACHE_TTL_SEC = 60;

interface MemoryEntry {
  value: unknown;
  expiresAtMs: number;
}

@Injectable()
export class RedisCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisCacheService.name);
  private readonly memory = new Map<string, MemoryEntry>();

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis | null) {}

  /** true — работаем через Redis (для /api/metrics и диагностики). */
  get isRedis(): boolean {
    return this.redis !== null;
  }

  async get<T>(key: string): Promise<T | null> {
    if (this.redis) {
      try {
        const raw = await this.redis.get(key);
        return raw === null ? null : (JSON.parse(raw) as T);
      } catch (err) {
        this.logger.warn(
          `Redis get failed (${key}), fallback to memory: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
    return this.getFromMemory<T>(key);
  }

  async set(key: string, value: unknown, ttlSec = DEFAULT_CACHE_TTL_SEC): Promise<void> {
    const payload = JSON.stringify(value);
    if (this.redis) {
      try {
        await this.redis.set(key, payload, "EX", ttlSec);
        return;
      } catch (err) {
        this.logger.warn(
          `Redis set failed (${key}), fallback to memory: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
    this.memory.set(key, {
      value,
      expiresAtMs: Date.now() + ttlSec * 1000,
    });
  }

  async del(key: string): Promise<void> {
    this.memory.delete(key);
    if (this.redis) {
      try {
        await this.redis.del(key);
      } catch {
        /* деградация тихая: кеш — не критичный путь */
      }
    }
  }

  /**
   * Массовая инвалидация по префиксу (например «events:»).
   * Redis: SCAN + DEL (не KEYS — не блокирует инстанс).
   */
  async delByPrefix(prefix: string): Promise<void> {
    for (const key of [...this.memory.keys()]) {
      if (key.startsWith(prefix)) this.memory.delete(key);
    }
    if (!this.redis) return;
    try {
      let cursor = "0";
      do {
        const [next, keys] = await this.redis.scan(
          cursor,
          "MATCH",
          `${prefix}*`,
          "COUNT",
          100,
        );
        cursor = next;
        if (keys.length > 0) await this.redis.del(...keys);
      } while (cursor !== "0");
    } catch {
      /* тихая деградация */
    }
  }

  /**
   * Классический cache-aside: вернуть из кеша или вычислить и сохранить.
   * Пример:
   *   const events = await cache.wrap('events:list', 60, () =>
   *     this.eventsRepo.findAll(),
   *   );
   */
  async wrap<T>(key: string, ttlSec: number, fn: () => Promise<T>): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;
    const fresh = await fn();
    await this.set(key, fresh, ttlSec);
    return fresh;
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis?.quit().catch(() => this.redis?.disconnect());
  }

  // --- in-memory fallback ----------------------------------------------

  private getFromMemory<T>(key: string): T | null {
    const entry = this.memory.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAtMs) {
      this.memory.delete(key);
      return null;
    }
    return entry.value as T;
  }
}
