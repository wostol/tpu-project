import { Controller, Get, Query } from "@nestjs/common";
import { ApiTags, ApiOperation } from "@nestjs/swagger";
import { NewsService } from "./news.service";
import { Public } from "../../common/decorators/public.decorator";

/**
 * NewsController — HTTP-слой новостей (Этап Р3, F-131 / B-202).
 *
 *   GET /api/news?limit=20 — опубликованные посты для ленты
 *   мероприятий (D1): закреплённые сверху, далее по дате.
 *
 * Публичный (анонимная афиша показывает новости без авторизации).
 */
@ApiTags("news")
@Controller("news")
export class NewsController {
  constructor(private readonly newsService: NewsService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: "Опубликованные новости для ленты (D1)" })
  list(@Query("limit") limit?: string) {
    return this.newsService.listPublished(
      limit ? parseInt(limit, 10) : 20,
    );
  }
}
