import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma.service";
import { currentSemester } from "../../../../shared/semester";
import type {
  AchievementRow,
  AchievementStats,
  AchievementForm,
  AchievementsRepositoryPort,
  AwardedAchievementRow,
  SeasonRef,
} from "../../../../application/ports/repositories/achievements.repository.port";

/**
 * PrismaAchievementsRepository — реализация порта витрины достижений (B-031).
 *
 * ЭТАП 6 (миграция 20261212111000_seasons_achievements):
 *   UserAchievement.semester (строка) → seasonId (FK на Season) +
 *   awardedTarget (снапшот порога, D14). Вся работа с кодами сезонов
 *   («autumn_2026») — НА ГРАНИЦЕ репозитория:
 *     • чтение: include season → season.code (контракт фронта сохранён,
 *       полка трофеев не меняется);
 *     • запись: код → findUnique(Season) → seasonId; кода нет в
 *       справочнике — выдача не происходит (false), факт не фальсифицируем;
 *     • границы текущего сезона — тоже из справочника (findCurrentSeason),
 *       фолбэк currentSemester() только если справочник не накрывает
 *       «сегодня» (SEASON_ATTENDED / SEASON_WINNER_COUNT / бонус физ-ры
 *       считают сезон одинаково — из одного источника).
 */
@Injectable()
export class PrismaAchievementsRepository implements AchievementsRepositoryPort {
  private readonly logger = new Logger(PrismaAchievementsRepository.name);

  constructor(private readonly prisma: PrismaService) {}

  async findAll(): Promise<AchievementRow[]> {
    const rows = await this.prisma.achievement.findMany({
      include: { category: true },
      orderBy: [
        { category: { sortOrder: "asc" } },
        { sortOrder: "asc" },
        { id: "asc" },
      ],
    });
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      title: r.title,
      description: r.description,
      categoryCode: r.category.code,
      categoryName: r.category.name,
      icon: r.icon,
      color: r.color,
      sortOrder: r.sortOrder,
      rule: r.rule,
      ruleParam: r.ruleParam,
      form: r.form as AchievementForm,
      tagline: r.tagline,
      seasonal: r.seasonal,
    }));
  }

  async findAwarded(userId: string): Promise<AwardedAchievementRow[]> {
    const rows = await this.prisma.userAchievement.findMany({
      where: { userId },
      include: {
        achievement: { select: { code: true } },
        // Э6: код сезона выдачи — из справочника через relation.
        season: { select: { code: true } },
      },
      orderBy: { awardedAt: "asc" },
    });
    return rows.map((r) => ({
      achievementId: r.achievementId,
      code: r.achievement.code,
      awardedAt: r.awardedAt,
      // Контракт фронта сохранён: semester = Season.code (NULL — пожизненная).
      semester: r.season?.code ?? null,
    }));
  }

  async award(
    userId: string,
    achievementId: number,
    semester: string | null = null,
    awardedTarget: number | null = null,
  ): Promise<boolean> {
    // Э6: код сезона → seasonId. Пожизненная (semester=null) — без справочника.
    let seasonId: number | null = null;
    if (semester) {
      const season = await this.prisma.season.findUnique({
        where: { code: semester },
        select: { id: true },
      });
      if (!season) {
        // Сезона нет в справочнике — сезонную ачивку выдать НЕЛЬЗЯ:
        // тихий промах хуже отказа (B-007: не фальсифицируем факты).
        this.logger.warn(
          `Achievements: сезон «${semester}» отсутствует в справочнике Season — ачивка ${achievementId} для ${userId} не выдана. Добавьте сезон через CRUD.`,
        );
        return false;
      }
      seasonId = season.id;
    }
    try {
      await this.prisma.userAchievement.create({
        data: {
          userId,
          achievementId,
          seasonId,
          // Снапшот порога — только у сезонной выдачи (D14).
          awardedTarget: seasonId != null ? (awardedTarget ?? null) : null,
        },
      });
      return true;
    } catch (err) {
      // Идемпотентность: пара уже выдана (в этом сезоне) — не ошибка.
      // Частичные уникальности: lifetime (userId+achievementId WHERE NULL)
      // и season (userId+achievementId+seasonId) — обе дают P2002.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        return false;
      }
      throw err;
    }
  }

  /**
   * Текущий сезон из справочника Season: интервал [startsAt, endsAt)
   * накрывает текущий момент. Э6 сделал справочник единственным источником
   * границ (раньше shared/semester.ts был вторым источником, аудит Э6).
   */
  async findCurrentSeason(): Promise<SeasonRef | null> {
    const now = new Date();
    const row = await this.prisma.season.findFirst({
      where: { startsAt: { lte: now }, endsAt: { gt: now } },
      orderBy: { startsAt: "desc" },
    });
    if (!row) return null;
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      from: row.startsAt,
      to: row.endsAt,
    };
  }

  async getStats(userId: string): Promise<AchievementStats> {
    // Границы сезона: справочник (источник истины после Э6), фолбэк —
    // shared/semester.ts (справочник не накрывает «сегодня»).
    const season = await this.findCurrentSeason();
    const range = season
      ? { from: season.from, to: season.to }
      : (() => {
          const s = currentSemester();
          return { from: s.from, to: s.to };
        })();

    const [
      user,
      attendedEvents,
      studyEventsAttended,
      winnerResults,
      podiumResults,
      topWinnerResults,
      attendedThisSemester,
      winnerResultsThisSemester,
    ] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: userId },
        select: { lifetimePoints: true },
      }),
      this.prisma.eventRegistration.count({
        where: { userId, status: "attended" },
      }),
      this.prisma.eventRegistration.count({
        where: {
          userId,
          status: "attended",
          event: { eventType: { code: "study" } },
        },
      }),
      this.prisma.eventRegistration.count({
        where: { userId, result: "winner" },
      }),
      this.prisma.eventRegistration.count({
        where: { userId, result: { in: ["prize", "winner"] } },
      }),
      this.prisma.eventRegistration.count({
        where: {
          userId,
          result: "winner",
          event: { tier: "top" },
        },
      }),
      this.prisma.eventRegistration.count({
        where: {
          userId,
          status: "attended",
          // Сезон стартовой серии — по ДАТЕ МЕРОПРИЯТИЯ, а не по дате
          // заявки: регистрация могла быть в прошлом сезоне.
          event: { startDate: { gte: range.from, lt: range.to } },
        },
      }),
      // Э6: SEASON_WINNER_COUNT — победы в ТЕКУЩЕМ сезоне (дата события
      // в границах сезона). Хват короны/кубка «чемпион сезона».
      this.prisma.eventRegistration.count({
        where: {
          userId,
          result: "winner",
          event: { startDate: { gte: range.from, lt: range.to } },
        },
      }),
    ]);
    return {
      lifetimePoints: user?.lifetimePoints ?? 0,
      attendedEvents,
      studyEventsAttended,
      winnerResults,
      podiumResults,
      topWinnerResults,
      attendedThisSemester,
      winnerResultsThisSemester,
    };
  }
}
