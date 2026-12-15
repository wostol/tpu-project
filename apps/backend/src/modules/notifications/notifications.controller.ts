import {
  Controller,
  Get,
  Put,
  Delete,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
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
  @ApiOperation({ summary: "Мои уведомления (B-024, диплинки Э7)" })
  getAll(@CurrentUser() user: AuthUser, @Query("limit") limit?: string) {
    return this.notifService.getAll(user.id, limit ? parseInt(limit) : 50);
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
