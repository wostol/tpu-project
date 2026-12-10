import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  ACHIEVEMENTS_REPOSITORY,
  type AchievementRow,
  type AchievementsRepositoryPort,
  type AchievementView,
} from "../../ports/repository-tokens";
import { EVENT_BUS_PORT, type IEventBusPort } from "../../ports/event-bus.port";
import {
  isRuleSatisfied,
  ruleProgress,
} from "../../../domain/achievements/achievement-rules";
import { AchievementAwarded } from "../../../domain/user/events/achievement-awarded.event";

/**
 * SyncAchievementsUseCase — синхронизация выданных достижений (B-031).
 *
 * Идемпотентный пересчёт: сверяет справочник ачивок с фактами
 * пользователя (AchievementStats) и выдаёт всё, что положено, но ещё
 * не выдано. Возвращает витрину — весь справочник с флагами achieved,
 * датами получения и прогрессом к неполученным (контракт
 * GET /profile/achievements; в /profile/me отдаётся только компактный
 * список фактов получения).
 *
 * Кто вызывает:
 *   • AchievementsHandler (шина) — после начисления баллов / отметки
 *     присутствия: новые ачивки публикуют AchievementAwarded →
 *     уведомление «Новое достижение»;
 *   • ProfileService.getAchievementsShowcase — ленивый ремонт истории:
 *     у старых данных, накопленных до миграции, ачивки доначисляются
 *     молча (notify=false), уведомления приходят только из шины при
 *     новой активности. Чтение GET /profile/me синхронизацию НЕ запускает.
 */
@Injectable()
export class SyncAchievementsUseCase {
  private readonly logger = new Logger(SyncAchievementsUseCase.name);

  constructor(
    @Inject(ACHIEVEMENTS_REPOSITORY)
    private readonly achievements: AchievementsRepositoryPort,
    @Inject(EVENT_BUS_PORT) private readonly bus: IEventBusPort,
  ) {}

  async execute(
    userId: string,
    options?: { notify?: boolean },
  ): Promise<AchievementView[]> {
    const notify = options?.notify ?? true;

    const [catalog, stats, awarded] = await Promise.all([
      this.achievements.findAll(),
      this.achievements.getStats(userId),
      this.achievements.findAwarded(userId),
    ]);
    const awardedAtById = new Map(
      awarded.map((a) => [a.achievementId, a.awardedAt]),
    );

    const view: AchievementView[] = [];
    const newlyAwarded: AchievementRow[] = [];

    for (const ach of catalog) {
      const alreadyAt = awardedAtById.get(ach.id) ?? null;
      let awardedAt = alreadyAt;

      if (!alreadyAt && isRuleSatisfied(ach, stats)) {
        const created = await this.achievements.award(userId, ach.id);
        if (created) {
          awardedAt = new Date();
          newlyAwarded.push(ach);
        }
      }

      view.push({
        id: ach.id,
        code: ach.code,
        title: ach.title,
        description: ach.description,
        category: ach.categoryCode,
        categoryName: ach.categoryName,
        icon: ach.icon,
        color: ach.color,
        achieved: awardedAt != null,
        awardedAt: awardedAt ? awardedAt.toISOString() : null,
        progress: awardedAt ? null : ruleProgress(ach, stats),
      });
    }

    if (notify && newlyAwarded.length > 0) {
      for (const ach of newlyAwarded) {
        try {
          await this.bus.publish(
            new AchievementAwarded(
              userId,
              ach.code,
              ach.title,
              ach.description,
            ),
          );
        } catch (err) {
          // Изоляция: уведомление не ломает синхронизацию.
          this.logger.error(
            `Achievements: не удалось опубликовать AchievementAwarded «${ach.code}»: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }

    if (newlyAwarded.length > 0) {
      this.logger.log(
        `Achievements: ${userId} — выдано новых: ${newlyAwarded.map((a) => a.code).join(", ")}`,
      );
    }

    return view;
  }
}
