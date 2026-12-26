import {
  Controller,
  Get,
  Put,
  Delete,
  Param,
  ParseIntPipe,
  Query,
  Res,
  Sse,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import type { Response } from "express";
import { NotificationsService } from "./notifications.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/interfaces/auth-user.interface";

/**
 * NotificationsController — HTTP-слой уведомлений (B-031: modules/).
 */
@ApiTags("notifications")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("notifications")
export class NotificationsController {
  constructor(private notifService: NotificationsService) {}

  @Get()
  @ApiOperation({
    summary:
      "Мои уведомления: без page — легаси-срез для колокольчика; с page — постраничный центр уведомлений (B-024, аудит профиля P0)",
  })
  getAll(
    @CurrentUser() user: AuthUser,
    @Query("limit") limit?: string,
    @Query("page") page?: string,
    @Query("unread") unread?: string,
  ) {
    if (page === undefined) {
      // Обратная совместимость: колокольчик старой версии вызывает
      // /notifications?limit=7 и ждёт голый массив (аудит, «Риски»).
      return this.notifService.getAll(user.id, limit ? parseInt(limit) : 50);
    }
    const unreadOnly = unread === "true" || unread === "1";
    return this.notifService.getPaged(
      user.id,
      Math.max(1, parseInt(page) || 1),
      Math.min(50, Math.max(1, parseInt(limit ?? "") || 20)),
      unreadOnly,
    );
  }

  @Get("unread-count")
  @ApiOperation({
    summary: "Число непрочитанных по всей истории (честный бейдж, 4.2)",
  })
  getUnreadCount(@CurrentUser() user: AuthUser) {
    return this.notifService.getUnreadCount(user.id);
  }

  /* LIVE-СТРИМ (SSE) — объявлен ДО параметрических :id-маршрутов, чтобы
   * Express сматчил литерал раньше шаблона. Схема событий — см.
   * NotificationsService.streamFor: ready / notification / ping.
   *
   * X-Accel-Buffering: no — чтобы nginx в проде не буферизовал поток
   * (иначе события «доезжают» пачкой по заполнению буфера, keepalive
   * бесполезен). Для dev (прокси Vite) заголовок безвреден. */
  @Sse("stream")
  @ApiOperation({
    summary:
      "Live-стрим уведомлений (SSE): ready/notification/ping — событие пушится сразу после коммита строки",
  })
  stream(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.set("X-Accel-Buffering", "no");
    return this.notifService.streamFor(user.id);
  }

  @Put("read-all")
  @ApiOperation({ summary: "Пометить все уведомления прочитанными" })
  markAllAsRead(@CurrentUser() user: AuthUser) {
    return this.notifService.markAllAsRead(user.id);
  }

  @Put(":id/read")
  @ApiOperation({ summary: "Пометить одно уведомление прочитанным" })
  markAsRead(
    @CurrentUser() user: AuthUser,
    @Param("id", ParseIntPipe) id: number,
  ) {
    return this.notifService.markAsRead(user.id, id);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Удалить уведомление" })
  delete(@CurrentUser() user: AuthUser, @Param("id", ParseIntPipe) id: number) {
    return this.notifService.delete(user.id, id);
  }
}
