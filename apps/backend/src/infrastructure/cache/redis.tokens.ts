/**
 * DI-токены Redis-инфраструктуры (I-001).
 *
 * Вынесены в отдельный файл, чтобы избежать циклических импортов:
 * redis.module.ts ↔ redis-cache.service.ts. При цикле CJS-загрузчик
 * отдаёт частичные exports — токен в @Inject() оказывался undefined
 * («Nest can't resolve dependencies of the RedisCacheService (?)»).
 */
export const REDIS_CLIENT = "REDIS_CLIENT";
export const REDIS_ENABLED = "REDIS_ENABLED";
