import { Module } from "@nestjs/common";
import { ProfileController } from "./profile.controller";
import { ProfileService } from "./profile.service";
import { NotificationSettingsService } from "./notification-settings.service";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";
import { ShopModule } from "../shop/shop.module";
import { AuthModule } from "../auth/auth.module";
import { EventBusModule } from "../../infrastructure/events/event-bus.module";
import { SyncAchievementsUseCase } from "../../application/use-cases/achievements/sync-achievements.use-case";

/**
 * ProfileModule — HTTP-модуль профиля (B-031).
 * B-025: ProfileService читает данные только через порты.
 * B-031: витрина достижений — SyncAchievementsUseCase для
 * GET /profile/achievements (ленивый ремонт выданных ачивок при
 * открытии вкладки, молча; уведомления — из шины). GET /profile/me
 * синхронизацию не запускает — только читает факты из UserAchievement.
 */
@Module({
  imports: [RepositoriesModule, ShopModule, AuthModule, EventBusModule],
  controllers: [ProfileController],
  providers: [ProfileService, NotificationSettingsService, SyncAchievementsUseCase],
})
export class ProfileModule {}
