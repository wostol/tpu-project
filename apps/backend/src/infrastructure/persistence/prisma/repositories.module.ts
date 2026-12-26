import { Module } from "@nestjs/common";
import { PrismaService } from "./prisma.service";
import { PrismaUnitOfWork } from "./prisma-unit-of-work";
import { NotificationsStreamHub } from "../../sse/notifications-stream.hub";
import { PrismaUsersRepository } from "./repositories/users.repository";
import { PrismaEventsRepository } from "./repositories/events.repository";
import { PrismaOrdersRepository } from "./repositories/orders.repository";
import { PrismaShopItemsRepository } from "./repositories/shop-items.repository";
import { PrismaLevelsRepository } from "./repositories/levels.repository";
import { PrismaPointsHistoryRepository } from "./repositories/points-history.repository";
import { PrismaNotificationsRepository } from "./repositories/notifications.repository";
import { PrismaScoringRulesRepository } from "./repositories/scoring-rules.repository";
import { PrismaAuditLogRepository } from "./repositories/audit-log.repository";
import { PrismaAchievementsRepository } from "./repositories/achievements.repository";
import {
  USERS_REPOSITORY,
  EVENTS_REPOSITORY,
  ORDERS_REPOSITORY,
  SHOP_ITEMS_REPOSITORY,
  LEVELS_REPOSITORY,
  POINTS_HISTORY_REPOSITORY,
  NOTIFICATIONS_REPOSITORY,
  SCORING_RULES_REPOSITORY,
  AUDIT_LOG_REPOSITORY,
  ACHIEVEMENTS_REPOSITORY,
} from "../../../application/ports/repository-tokens";
import { UNIT_OF_WORK } from "../../../application/ports/unit-of-work.port";

/**
 * RepositoriesModule — привязка портов к Prisma-реализациям (B-025, B-031).
 *
 * «Контроллеры зависят от use cases, use cases — от домена и портов,
 * инфраструктура реализует порты» — эта привязка и есть место, где
 * конкретный Prisma подставляется под абстракцию (Dependency Inversion).
 */
@Module({
  providers: [
    PrismaService,
    PrismaUnitOfWork,
    // SSE-хаб live-уведомлений: провайдится здесь, потому что его главный
    // издатель — PrismaNotificationsRepository (см. класс хаба), а ещё он
    // нужен NotificationsService для эндпоинта /notifications/stream.
    // Экспорт наружу — чтобы NotificationsModule (и любой другой) мог его
    // внедрить без отдельного модуля.
    NotificationsStreamHub,
    { provide: USERS_REPOSITORY, useClass: PrismaUsersRepository },
    { provide: EVENTS_REPOSITORY, useClass: PrismaEventsRepository },
    { provide: ORDERS_REPOSITORY, useClass: PrismaOrdersRepository },
    { provide: SHOP_ITEMS_REPOSITORY, useClass: PrismaShopItemsRepository },
    { provide: LEVELS_REPOSITORY, useClass: PrismaLevelsRepository },
    {
      provide: POINTS_HISTORY_REPOSITORY,
      useClass: PrismaPointsHistoryRepository,
    },
    {
      provide: NOTIFICATIONS_REPOSITORY,
      useClass: PrismaNotificationsRepository,
    },
    {
      provide: SCORING_RULES_REPOSITORY,
      useClass: PrismaScoringRulesRepository,
    },
    { provide: AUDIT_LOG_REPOSITORY, useClass: PrismaAuditLogRepository },
    {
      provide: ACHIEVEMENTS_REPOSITORY,
      useClass: PrismaAchievementsRepository,
    },
    { provide: UNIT_OF_WORK, useClass: PrismaUnitOfWork },
  ],
  exports: [
    PrismaService,
    NotificationsStreamHub,
    USERS_REPOSITORY,
    EVENTS_REPOSITORY,
    ORDERS_REPOSITORY,
    SHOP_ITEMS_REPOSITORY,
    LEVELS_REPOSITORY,
    POINTS_HISTORY_REPOSITORY,
    NOTIFICATIONS_REPOSITORY,
    SCORING_RULES_REPOSITORY,
    AUDIT_LOG_REPOSITORY,
    ACHIEVEMENTS_REPOSITORY,
    UNIT_OF_WORK,
  ],
})
export class RepositoriesModule {}
