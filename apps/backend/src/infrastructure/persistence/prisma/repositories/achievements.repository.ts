import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma.service";
import { currentSemester } from "../../../../shared/semester";
import type {
  AchievementRow,
  AchievementStats,
  AchievementForm,
  AchievementsRepositoryPort,
  AwardedAchievementRow,
} from "../../../../application/ports/repositories/achievements.repository.port";

/**
 * PrismaAchievementsRepository — реализация порта витрины достижений (B-031).
 *
 * 3НФ: категория приходит include'ом справочника (код+имя). Сезонные
 * счётчики (SEASON_ATTENDED / attendedThisSemester) считаются по границам
 * currentSemester() из shared/semester.ts — «куда падает лето» зафиксировано
 * в одном месте, полка трофеев и экспорт B-022 считают одинаково.
 */
@Injectable()
export class PrismaAchievementsRepository implements AchievementsRepositoryPort {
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
      include: { achievement: { select: { code: true } } },
      orderBy: { awardedAt: "asc" },
    });
    return rows.map((r) => ({
      achievementId: r.achievementId,
      code: r.achievement.code,
      awardedAt: r.awardedAt,
      semester: r.semester,
    }));
  }

  async award(
    userId: string,
    achievementId: number,
    semester: string | null = null,
  ): Promise<boolean> {
    try {
      await this.prisma.userAchievement.create({
        data: { userId, achievementId, semester },
      });
      return true;
    } catch (err) {
      // Идемпотентность: пара уже выдана (в этом семестре) — не ошибка.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        return false;
      }
      throw err;
    }
  }

  async getStats(userId: string): Promise<AchievementStats> {
    // Сезонные цели считаются по ТЕКУЩЕМУ семестру (shared/semester.ts).
    const semester = currentSemester();
    const [
      user,
      attendedEvents,
      studyEventsAttended,
      winnerResults,
      podiumResults,
      topWinnerResults,
      attendedThisSemester,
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
          // Семестр стартовой серии — по ДАТЕ МЕРОПРИЯТИЯ, а не по дате
          // заявки: регистрация могла быть в прошлом семестре.
          event: { startDate: { gte: semester.from, lt: semester.to } },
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
    };
  }
}
