import { Module } from "@nestjs/common";
import { CqrsModule } from "@nestjs/cqrs";
import { NestEventBusAdapter } from "./nest-event-bus.adapter";
import { EVENT_BUS_PORT } from "../../application/ports/event-bus.port";
import { LevelUpHandler } from "../../application/handlers/level-up.handler";
import { NotificationHandler } from "../../application/handlers/notification.handler";
import { AuditLogHandler } from "../../application/handlers/audit-log.handler";
import { AchievementsHandler } from "../../application/handlers/achievements.handler";
import { SyncAchievementsUseCase } from "../../application/use-cases/achievements/sync-achievements.use-case";
import { RepositoriesModule } from "../persistence/prisma/repositories.module";

/**
 * EventBusModule — сборка шины доменных событий (B-024).
 *
 * Привязывает IEventBusPort к адаптеру @nestjs/cqrs и регистрирует
 * обработчики как провайдеры — DI гарантирует подписку (CqrsModule
 * сканирует @EventsHandler по всему приложению на bootstrap).
 *
 * «Гарантия: после начисления баллов ВСЕГДА проверяется уровень —
 * LevelUpHandler подписан на PointsAwarded на уровне DI» (диаграмма 2).
 */
@Module({
  imports: [CqrsModule, RepositoriesModule],
  providers: [
    { provide: EVENT_BUS_PORT, useClass: NestEventBusAdapter },
    // Обработчики доменных событий (B-024, диаграмма 2):
    LevelUpHandler,
    NotificationHandler,
    AuditLogHandler,
    // B-031: авто-выдача достижений после баллов/отметки присутствия.
    AchievementsHandler,
    SyncAchievementsUseCase,
  ],
  exports: [EVENT_BUS_PORT],
})
export class EventBusModule {}
