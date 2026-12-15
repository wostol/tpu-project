import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/decorators/audit.decorator";
import { AuditInterceptor } from "../../common/interceptors/audit.interceptor";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/interfaces/auth-user.interface";
import { NewsService } from "./news.service";
import { CreateNewsDto, UpdateNewsDto } from "./dto/news.dto";

/**
 * NewsAdminController — админ-CRUD новостей (Этап Р4, B-202).
 *
 * По образцу events-admin/shop-admin: @Roles('ADMIN') + @Audit — каждое
 * действие пишется в журнал аудита (B-030, ТЗ A.02.01). Управление —
 * через Swagger UI / curl (админ-сайта нет — дорожная карта, B-023).
 *
 *   GET    /api/admin/news      — все посты (включая черновики)
 *   POST   /api/admin/news      — создать (authorId = текущий админ)
 *   PUT    /api/admin/news/:id  — изменить (публикация проставляет дату)
 *   DELETE /api/admin/news/:id  — удалить
 *
 * Публичный контрагент — GET /api/news (NewsController): только
 * опубликованные, по убыванию даты публикации (D1).
 */
@ApiTags("news-admin")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(AuditInterceptor)
@Controller("admin/news")
export class NewsAdminController {
  constructor(private readonly newsService: NewsService) {}

  @Get()
  @Roles("ADMIN")
  @ApiOperation({ summary: "Все новости, включая черновики (админ, B-202)" })
  list() {
    return this.newsService.listForAdmin();
  }

  @Post()
  @Roles("ADMIN")
  @Audit("create-news-post", "NewsPost")
  @ApiOperation({ summary: "Создать новость (B-202; slug из заголовка)" })
  create(@Body() dto: CreateNewsDto, @CurrentUser() user: AuthUser) {
    return this.newsService.create(dto, user.id);
  }

  @Put(":id")
  @Roles("ADMIN")
  @Audit("update-news-post", "NewsPost")
  @ApiOperation({
    summary: "Изменить новость (B-202; первая публикация ставит дату)",
  })
  update(@Param("id", ParseIntPipe) id: number, @Body() dto: UpdateNewsDto) {
    return this.newsService.update(id, dto);
  }

  @Delete(":id")
  @Roles("ADMIN")
  @Audit("delete-news-post", "NewsPost")
  @ApiOperation({ summary: "Удалить новость (B-202)" })
  async remove(@Param("id", ParseIntPipe) id: number) {
    return this.newsService.remove(id);
  }
}
