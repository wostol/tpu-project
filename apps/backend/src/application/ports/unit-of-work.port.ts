import type { UsersRepositoryPort } from "./repositories/users.repository.port";
import type { EventsRepositoryPort } from "./repositories/events.repository.port";
import type { OrdersRepositoryPort } from "./repositories/orders.repository.port";
import type { ShopItemsRepositoryPort } from "./repositories/shop-items.repository.port";
import type { LevelsRepositoryPort } from "./repositories/levels.repository.port";
import type { PointsHistoryRepositoryPort } from "./repositories/points-history.repository.port";
import type { NotificationsRepositoryPort } from "./repositories/notifications.repository.port";
import type { ScoringRulesRepositoryPort } from "./repositories/scoring-rules.repository.port";
import type { AuditLogRepositoryPort } from "./repositories/audit-log.repository.port";

/**
 * RepositoryRegistry — набор репозиториев, работающих В ОДНОЙ транзакции.
 * Выдаётся UnitOfWork'ом: все записи внутри work() атомарны.
 */
export interface RepositoryRegistry {
  users: UsersRepositoryPort;
  events: EventsRepositoryPort;
  orders: OrdersRepositoryPort;
  shopItems: ShopItemsRepositoryPort;
  levels: LevelsRepositoryPort;
  pointsHistory: PointsHistoryRepositoryPort;
  notifications: NotificationsRepositoryPort;
  scoringRules: ScoringRulesRepositoryPort;
  auditLog: AuditLogRepositoryPort;
}

/**
 * UnitOfWorkPort — порт единицы работы (транзакции).
 *
 * Application layer не знает про Prisma $transaction — только про этот
 * интерфейс. Инфраструктура открывает транзакцию и выдаёт связанные
 * с ней репозитории (каждый пишет в рамках одного tx-клиента).
 *
 * B-018: «в одной транзакции: обновить EventRegistration.status,
 * увеличить User.totalPoints, создать PointsHistory…» — реализуется
 * именно через UnitOfWork.
 */
export interface UnitOfWorkPort {
  run<T>(work: (repos: RepositoryRegistry) => Promise<T>): Promise<T>;
}

export const UNIT_OF_WORK = "UNIT_OF_WORK";
