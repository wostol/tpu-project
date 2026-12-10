import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma.service";
import type {
  AchievementRow,
  AchievementStats,
  AchievementsRepositoryPort,
  AwardedAchievementRow,
} from "../../../../application/ports/repositories/achievements.repository.port";

/**
 * PrismaAchievementsRepository — реализация порта витрины достижений (B-031).
 *
 * 3НФ: категория приходит include'ом справочника (код+имя), учебная
 * активность считается через event.eventType.code = 'study' — без
 * дублирования домена кодов в строках.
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
    }));
  }

  async award(userId: string, achievementId: number): Promise<boolean> {
    try {
      await this.prisma.userAchievement.create({
        data: { userId, achievementId },
      });
      return true;
    } catch (err) {
      // Идемпотентность: пара уже выдана — это не ошибка.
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
    const [user, attendedEvents, studyEventsAttended, winnerResults] =
      await Promise.all([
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
      ]);
    return {
      lifetimePoints: user?.lifetimePoints ?? 0,
      attendedEvents,
      studyEventsAttended,
      winnerResults,
    };
  }
}
