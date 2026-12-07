/**
 * MetricsInterceptor — latency/count по каждому HTTP-роуту (I-007).
 *
 * Глобальный (APP_INTERCEPTOR в metrics.module.ts): пишет в
 * http_requests_total и http_request_duration_seconds. Путь
 * нормализуется (/api/events/42 → /api/events/:id), чтобы метрики
 * не разлетались на бесконечные уникальные лейблы.
 */
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import type { Request, Response } from "express";
import { tap } from "rxjs";
import { MetricsService, normalizeRoute } from "./metrics.service";

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    if (context.getType<string>() !== "http") return next.handle();

    const start = process.hrtime.bigint();
    const req: Request = context.switchToHttp().getRequest<Request>();
    const res: Response = context.switchToHttp().getResponse<Response>();
    const route = normalizeRoute(req.originalUrl ?? req.url);
    const method = req.method;

    return next.handle().pipe(
      tap({
        next: () => this.record(route, method, res.statusCode, start),
        error: () => this.record(route, method, res.statusCode, start),
      }),
    );
  }

  private record(route: string, method: string, status: number, start: bigint): void {
    try {
      const seconds = Number(process.hrtime.bigint() - start) / 1e9;
      this.metrics.httpRequestsTotal.inc({ route, method, status: String(status) });
      this.metrics.httpDuration.observe({ route, method }, seconds);
    } catch {
      /* метрики не должны ронять запрос */
    }
  }
}
