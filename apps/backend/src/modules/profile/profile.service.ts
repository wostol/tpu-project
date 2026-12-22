import { Injectable, NotFoundException } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import {
  ACHIEVEMENTS_REPOSITORY,
  EVENTS_REPOSITORY,
  LEVELS_REPOSITORY,
  ORDERS_REPOSITORY,
  POINTS_HISTORY_REPOSITORY,
  USERS_REPOSITORY,
  type AchievementsRepositoryPort,
  type EventsRepositoryPort,
  type LevelsRepositoryPort,
  type OrdersRepositoryPort,
  type PointsHistoryRepositoryPort,
  type UsersRepositoryPort,
} from "../../application/ports/repository-tokens";
import { OrderMapper } from "../shop/order-mapper";
import { currentSemester } from "../../shared/semester";
import { SyncAchievementsUseCase } from "../../application/use-cases/achievements/sync-achievements.use-case";

/** Р3 (F-133): версия текста согласия на ПДн, раздаётся фронту. */
export const PD_CONSENT_CURRENT_VERSION = "2026-12-v1";

/**
 * ProfileService — профиль пользователя (query-сторона).
 *
 * B-025: ВСЕ обращения к данным — через порты репозиториев
 * (ProfileService больше не ходит в Prisma напрямую — задача B-025).
 *
 * B-016: /profile/me отдаёт physEdBonus отдельно от totalPoints.
 * B-019: /profile/me отдаёт историю уровней и выданные призы
 * (вместо фейковых ачивок, B-007).
 * B-031: /profile/me отдаёт achievements — ТОЛЬКО факты получения
 * (code + awardedAt из UserAchievement, без справочника — он статичен
 * и не должен дублироваться в каждом ответе профиля). Вся витрина
 * (справочник + прогресс + идемпотентная синхронизация) — отдельный
 * GET /profile/achievements; чтение профиля больше ничего не пишет.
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
    @Inject(ACHIEVEMENTS_REPOSITORY)
    private readonly achievementsRepo: AchievementsRepositoryPort,
    private readonly orderMapper: OrderMapper,
    private readonly syncAchievements: SyncAchievementsUseCase,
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
    // Если currentLevelId не задан или уровня с таким id нет — find вернёт
    // undefined и сработает ?? dynamicLevel. Это эквивалент прежнего
    // тернарника «(cond ? (find(...) ?? null) : null) ?? dynamicLevel»,
    // но без паттерна, который встроенный в VS Code TypeScript 7.x
    // помечает как TS2871 «This expression is always nullish»
    // (workspace TS 5.x молчит — проверено на 5.9.3 и 7.0.2).
    const currentLevel =
      levels.find((l) => l.id === user.currentLevelId) ?? dynamicLevel;

    const fullName =
      [user.lastName, user.firstName, user.middleName]
        .filter(Boolean)
        .join(" ") || user.username;

    // B-019: история переходов и призы (через LevelsRepositoryPort).
    const levelHistory = await this.levels.findLevelHistory(userId);
    const awardedPrizes = await this.levels.findAwardedPrizes(userId);
    const registeredEvents = await this.events.findRegisteredEventIds(userId);

    // LR7 I.06.01: «Бонус по физкультуре (накоплено за семестр)» —
    // сумма записей PointsHistory entryType='phys_ed_bonus' за текущий
    // учебный семестр (см. shared/semester.ts). Отдаётся отдельно от
    // накопленного за всё время physEdBonus.
    const semester = currentSemester();
    const physEdBonusSemester = await this.pointsHistory.sumUserPhysEdBonus(
      userId,
      semester.from,
      semester.to,
    );

    // B-031: только факты получения (код + дата) из UserAchievement —
    // компактный «личный» список. Справочник (названия, иконки, пороги),
    // флаги achieved и прогресс — в GET /profile/achievements (витрина),
    // чтобы не гонять статичные ~11 объектов в каждом ответе профиля
    // и не делать запись при чтении /me.
    const earnedAchievements = await this.achievementsRepo.findAwarded(userId);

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
      // LR7 I.06.01: бонус физ-ры за текущий семестр + метка семестра.
      physEdBonusSemester,
      semesterCode: semester.code,
      semesterLabel: semester.label,

      // snake_case — чтобы PointsTab/AchievementsTab читали без маппинга
      level: currentLevel
        ? {
            id: currentLevel.id,
            name: currentLevel.name,
            // Аудит корзины (§6): машинный код уровня — фронту нужен для
            // превью скидки «Платинового льва» (B-021) на экране корзины;
            // решение о скидке всё равно остаётся за сервером на checkout.
            code: currentLevel.code,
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

      // B-031: полученные ачивки — только личные факты (без справочника).
      // semester — код семестра выдачи (у сезонных трофеев; NULL у пожизненных):
      // полка трофеев раскладывает факты по рядам-сезонам на фронте.
      achievements: earnedAchievements.map((a) => ({
        code: a.code,
        awardedAt: a.awardedAt.toISOString(),
        semester: a.semester,
      })),

      registeredEvents: Array.from(registeredEvents),

      // Р3 (F-133, D10): факт согласия на обработку ПДн.
      // NULL = плашка согласия показывается при первом входе.
      pdConsent: user.pdConsentAt
        ? {
            at: user.pdConsentAt.toISOString(),
            version: user.pdConsentVersion,
            source: user.pdConsentSource,
          }
        : null,
    };
  }

  /**
   * Р3 (F-133, D10): PUT /profile/pd-consent — фиксация согласия
   * (дата = сейчас, версия текста, источник «banner»). Идемпотентно:
   * первый факт не перезатирается (см. UsersRepository.recordPdConsent).
   */
  async acceptPdConsent(userId: string, version?: string, source?: string) {
    const consent = await this.users.recordPdConsent(userId, {
      version: version?.trim() || PD_CONSENT_CURRENT_VERSION,
      source: source?.trim() || "banner",
    });
    return {
      at: consent.at.toISOString(),
      version: consent.version,
      source: consent.source,
    };
  }

  /**
   * GET /profile/achievements — витрина достижений (B-031): весь справочник
   * с флагами achieved, датами получения и прогрессом к неполученным.
   * Здесь же идемпотентная синхронизация (ленивый ремонт): старые заслуги,
   * накопленные до миграции, доначисляются молча (notify=false); уведомления
   * о новых ачивках публикует AchievementsHandler из шины при новой
   * активности (PointsAwarded / AttendanceMarked).
   */
  getAchievementsShowcase(userId: string) {
    return this.syncAchievements.execute(userId, { notify: false });
  }
}
