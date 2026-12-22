/**
 * HttpCacheInterceptor — кеширование GET-ответов (I-001, ТЗ SR.01.01).
 *
 * Эквивалент Nest-овского CacheInterceptor, но:
 *   - работает поверх RedisCacheService (Redis с деградацией в память);
 *   - кеширует ТОЛЬКО анонимные запросы: у авторизованных пользователей
 *     ответы персональные (isRegistered и т.п.) — их нельзя склеивать
 *     по URL. Позже можно ввести ключ `http:{userId}:{url}`;
 *   - TTL задаётся декоратором @HttpCacheTTL(seconds) на хендлере,
 *     по умолчанию — 60 секунд.
 *
 * Включение на контроллере (Фаза 3, когда будете готовы):
 *
 *   @Controller('events')
 *   @UseInterceptors(HttpCacheInterceptor)          // ← одна строка
 *   export class EventsController { ... }
 *
 * Рекомендованные места (из дорожной карты):
 *   GET /api/events   — TTL 60 сек + delByPrefix('http:GET:/api/events')
 *                        в RegisterForEvent/UnregisterFromEvent use cases;
 *   GET /api/levels   — TTL 300 сек (меняются редко);
 *   GET /api/shop     — TTL 60 сек + инвалидация при создании/правке товара.
 *
 * Инвалидация из use case:
 *   this.cache.delByPrefix('http:GET:/api/events');
 */
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
  StreamableFile,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Reflector } from "@nestjs/core";
import type { Request, Response } from "express";
import { of, tap } from "rxjs";
import { RedisCacheService } from "./redis-cache.service";

export const HTTP_CACHE_TTL_KEY = "http:cache:ttl";
export const HTTP_CACHE_KEY_PREFIX = "http:GET:";

/**
 * Декоратор TTL на конкретный хендлер:
 *   @Get()
 *   @HttpCacheTTL(120)            // 2 минуты
 *   list() { ... }
 */
export const HttpCacheTTL = (ttlSec: number): MethodDecorator =>
  SetMetadata(HTTP_CACHE_TTL_KEY, ttlSec);

@Injectable()
export class HttpCacheInterceptor implements NestInterceptor {
  constructor(
    private readonly cache: RedisCacheService,
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType<string>() !== "http") return next.handle();

    const req: Request = context.switchToHttp().getRequest<Request>();
    const res: Response = context.switchToHttp().getResponse<Response>();

    // Кешируем только GET без авторизации (см. докблок выше).
    if (req.method !== "GET" || req.user) return next.handle();
    // По умолчанию выключено на проде, пока вы явно не повесили
    // @UseInterceptors(HttpCacheInterceptor) — безопасная «почва».
    if (!this.cacheEnabled()) return next.handle();

    const key = `${HTTP_CACHE_KEY_PREFIX}${req.originalUrl ?? req.url}`;
    const ttl = this.resolveTtl(context);

    const cached = await this.cache.get<unknown>(key);
    if (cached !== null) {
      res.setHeader("X-Cache", "HIT");
      res.setHeader("Cache-Control", `private, max-age=${ttl}`);
      return of(cached);
    }

    res.setHeader("X-Cache", "MISS");
    return next.handle().pipe(
      tap(async (body) => {
        // Ошибки и стримы не кешируем.
        if (res.statusCode >= 400 || body instanceof StreamableFile) return;
        if (body === undefined || body === null) return;
        await this.cache.set(key, body, ttl).catch(() => undefined);
      }),
    );
  }

  private cacheEnabled(): boolean {
    // ENV-рубильник CACHE_ENABLED (по умолчанию true). Позволяет
    // отключить кеш на конкретном стенде, не трогая код.
    const flag = this.config.get<string>("cache.enabled");
    return flag !== "false";
  }

  private resolveTtl(context: ExecutionContext): number {
    const fromHandler = this.reflector.get<number | undefined>(
      HTTP_CACHE_TTL_KEY,
      context.getHandler(),
    );
    if (fromHandler && fromHandler > 0) return fromHandler;
    return Number(this.config.get<string>("cache.defaultTtlSec") ?? 60);
  }
}
