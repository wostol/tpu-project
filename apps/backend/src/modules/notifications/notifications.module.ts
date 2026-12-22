import { Module } from "@nestjs/common";
import { NotificationsController } from "./notifications.controller";
import { NotificationsService } from "./notifications.service";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";
import { AuthModule } from "../auth/auth.module";

/**
 * NotificationsModule — HTTP-модуль уведомлений (B-031).
 */
@Module({
  imports: [RepositoriesModule, AuthModule],
  controllers: [NotificationsController],
  providers: [NotificationsService],
})
export class NotificationsModule {}
