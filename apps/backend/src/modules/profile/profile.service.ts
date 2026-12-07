import { Injectable, NotFoundException } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import {
  EVENTS_REPOSITORY,
  LEVELS_REPOSITORY,
  ORDERS_REPOSITORY,
  POINTS_HISTORY_REPOSITORY,
  USERS_REPOSITORY,
  type EventsRepositoryPort,
  type LevelsRepositoryPort,
  type OrdersRepositoryPort,
  type PointsHistoryRepositoryPort,
  type UsersRepositoryPort,
} from "../../application/ports/repository-tokens";
import { OrderMapper } from "../shop/order-mapper";

/**
 * ProfileService — профиль пользователя (query-сторона).
 *
 * B-025: ВСЕ обращения к данным — через порты репозиториев
 * (ProfileService больше не ходит в Prisma напрямую — задача B-025).
 *
 * B-016: /profile/me отдаёт physEdBonus отдельно от totalPoints.
 * B-019: /profile/me отдаёт историю уровней и выданные призы
 * (вместо фейковых ачивок, B-007).
 */
@Injectable()
export class ProfileService {
  constructor(
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepositoryPort,
    @Inject(LEVELS_REPOSITORY) private readonly levels: LevelsRepositoryPort,
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepositoryPort,
    @Inject(POINTS_HISTORY_REPOSITORY)
    private readonly pointsHistory: PointsHistoryRepositoryPort,
    @Inject(EVENTS_REPOSITORY) private readonly events: EventsRepositoryPort,
    private readonly orderMapper: OrderMapper,
  ) {}

  /** Список заказов — компактные summary без массива позиций. */
  async getOrders(userId: string) {
    const orders = await this.orders.findByUserId(userId);
    return orders.map((o) => this.orderMapper.toSummary(o));
  }

  /** Детали одного заказа — только своего (иначе NotFound, не 403). */
  async getOrderById(id: number, userId: string) {
    const order = await this.orders.findById(id);
    if (!order || order.userId !== userId) {
      throw new NotFoundException("Заказ не найден");
    }
    return this.orderMapper.toDetail(order);
  }

  async getPoints(userId: string, page: number = 1, limit: number = 20) {
    const { items, total } = await this.pointsHistory.findByUserPaged(
      userId,
      page,
      limit,
    );
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  /**
   * /profile/me — профиль с уровнем.
   *
   * Задача 2: уровень — от lifetimePoints. B-019: User.currentLevelId
   * фиксируется LevelUpHandler'ом; если не зафиксирован — динамический
   * расчёт (фолбэк, чтобы данные до рефакторинга не «теряли» уровень).
   */
  async getMe(userId: string) {
    const user = await this.users.findProfileById(userId);
    if (!user) throw new NotFoundException("Пользователь не найден");

    const levels = await this.levels.findAll();

    const dynamicLevel =
      [...levels].reverse().find((l) => l.minPoints <= user.lifetimePoints) ??
      levels[0] ??
      null;
    // B-019: предпочитаем зафиксированный LevelUpHandler'ом уровень.
    const currentLevel =
      (user.currentLevelId != null
        ? (levels.find((l) => l.id === user.currentLevelId) ?? null)
        : null) ?? dynamicLevel;

    const fullName =
      [user.lastName, user.firstName, user.middleName]
        .filter(Boolean)
        .join(" ") || user.username;

    // B-019: история переходов и призы (через LevelsRepositoryPort).
    const levelHistory = await this.levels.findLevelHistory(userId);
    const awardedPrizes = await this.levels.findAwardedPrizes(userId);
    const registeredEvents = await this.events.findRegisteredEventIds(userId);

    return {
      id: user.id,
      email: user.email,
      fullName,
      firstName: user.firstName,
      lastName: user.lastName,
      middleName: user.middleName,
      username: user.username,
      group: user.group,
      faculty: user.faculty,
      role: user.role,
      totalPoints: user.totalPoints, // текущий баланс
      lifetimePoints: user.lifetimePoints, // всего заработано — для уровня
      physEdBonus: user.physEdBonus, // B-016: бонус физ-ры отдельно

      // snake_case — чтобы PointsTab/AchievementsTab читали без маппинга
      level: currentLevel
        ? {
            id: currentLevel.id,
            name: currentLevel.name,
            min_points: currentLevel.minPoints,
            color: currentLevel.color,
            bonus_percent: currentLevel.bonusPercent,
            privileges: [],
            description: currentLevel.description ?? "",
          }
        : null,

      levels: levels.map((l) => ({
        id: l.id,
        name: l.name,
        min_points: l.minPoints,
        color: l.color,
        description: l.description ?? "",
        bonus_percent: l.bonusPercent,
      })),

      // B-019 + B-007: реальные достижения вместо фейковых.
      levelHistory: levelHistory.map((h) => ({
        id: h.id,
        fromLevel: h.fromLevel,
        toLevel: h.toLevel,
        points: h.points,
        createdAt: h.createdAt.toISOString(),
      })),
      awardedPrizes: awardedPrizes.map((p) => ({
        id: p.id,
        levelId: p.levelId,
        prize: p.prize,
        createdAt: p.createdAt.toISOString(),
      })),

      registeredEvents: Array.from(registeredEvents),
    };
  }
}
