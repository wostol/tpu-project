import { Injectable } from "@nestjs/common";
import { PrismaService } from "./prisma.service";
import { NotificationsStreamHub } from "../../sse/notifications-stream.hub";
import type {
  UnitOfWorkPort,
  RepositoryRegistry,
} from "../../../application/ports/unit-of-work.port";
import { PrismaUsersRepository } from "./repositories/users.repository";
import { PrismaEventsRepository } from "./repositories/events.repository";
import { PrismaOrdersRepository } from "./repositories/orders.repository";
import { PrismaShopItemsRepository } from "./repositories/shop-items.repository";
import { PrismaLevelsRepository } from "./repositories/levels.repository";
import { PrismaPointsHistoryRepository } from "./repositories/points-history.repository";
import { PrismaNotificationsRepository } from "./repositories/notifications.repository";
import { PrismaScoringRulesRepository } from "./repositories/scoring-rules.repository";
import { PrismaAuditLogRepository } from "./repositories/audit-log.repository";

/**
 * PrismaUnitOfWork — реализация UnitOfWorkPort (B-031: инфраструктура
 * реализует порты).
 *
 * Открывает интерактивную транзакцию Prisma и выдаёт репозитории,
 * привязанные к tx-клиенту: все записи внутри work() атомарны
 * (требование B-018: «в одной транзакции»).
 */
@Injectable()
export class PrismaUnitOfWork implements UnitOfWorkPort {
  // SSE-хаб передаётся в tx-бинд репозиторий уведомлений: контракт порта
  // create() возвращает строку и пушит её в live-поток. Сегодня НИ один
  // use case не создаёт уведомления внутри транзакции (события публикуются
  // ПОСЛЕ uow.run — см. create-order.use-case / level-up.handler), поэтому
  // эмит всегда случается по закоммиченной строке. Если когда-нибудь
  // появится repos.notifications.create внутри work() — эмит уйдёт до
  // коммита, и при откате транзакции клиент увидит «фантом». Правильное
  // решение на тот день: отложенный эмит по завершению транзакции.
  constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsStreamHub: NotificationsStreamHub,
  ) {}

  async run<T>(work: (repos: RepositoryRegistry) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      const registry: RepositoryRegistry = {
        users: new PrismaUsersRepository(tx),
        events: new PrismaEventsRepository(tx),
        orders: new PrismaOrdersRepository(tx),
        shopItems: new PrismaShopItemsRepository(tx),
        levels: new PrismaLevelsRepository(tx),
        pointsHistory: new PrismaPointsHistoryRepository(tx),
        notifications: new PrismaNotificationsRepository(
          tx,
          this.notificationsStreamHub,
        ),
        scoringRules: new PrismaScoringRulesRepository(tx),
        auditLog: new PrismaAuditLogRepository(tx),
      };
      return work(registry);
    });
  }
}
