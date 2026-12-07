/**
 * MetricsController — GET /api/metrics (I-007).
 *
 * Отдаёт метрики в Prometheus text format. Эндпоинт публичный
 * (@Public — иначе JwtAuthGuard его закроет), но в проде его
 * закрывает Nginx: снаружи доступен только с внутренних адресов
 * (см. docker/nginx.conf, location /api/metrics → allow/deny).
 */
import { Controller, Get, Header, HttpCode } from "@nestjs/common";
import { ApiExcludeEndpoint } from "@nestjs/swagger";
import { Public } from "../../common/decorators/public.decorator";
import { MetricsService } from "./metrics.service";

@Controller("metrics")
export class MetricsController {
  constructor(private readonly metrics: MetricsService) {}

  @Get()
  @Public()
  @HttpCode(200)
  @Header("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
  @ApiExcludeEndpoint()
  async scrape(): Promise<string> {
    return this.metrics.render();
  }
}
