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
import {
  currentSemester,
  normalizeSemesterCode,
} from "../../../shared/semester";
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
 * Полка трофеев: пожизненные (milestone) — выдаются один раз навсегда;
 * сезонные — выдаются в рамках ТЕКУЩЕГО сезона (Э6: UserAchievement.seasonId
 * = FK на Season; код сезона берётся из справочника через репозиторий),
 * витрина отвечает про текущий сезон: achieved = «выдан в этом сезоне»,
 * выдача в прошлых сезонах — факт летописи, который фронт читает
 * из /profile/me.
 *
 * ЭТАП 6: границы и код текущего сезона — из СПРАВОЧНИКА Season
 * (achievements.findCurrentSeason()); shared/semester.ts остаётся
 * фолбэком на случай, если справочник не накрывает «сегодня».
 * awardedTarget — снапшот порога на момент выдачи (D14).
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

    // Э6: сезон — из справочника Season (источник истины). Фолбэк
    // currentSemester() — только если справочник не накрывает «сегодня».
    const seasonRef = await this.achievements.findCurrentSeason();
    const semester = seasonRef
      ? { code: seasonRef.code, from: seasonRef.from, to: seasonRef.to }
      : currentSemester();

    const [catalog, stats, awarded] = await Promise.all([
      this.achievements.findAll(),
      this.achievements.getStats(userId),
      this.achievements.findAwarded(userId),
    ]);

    // Все выдачи, сгруппированные по ачивке: у сезонных строк несколько
    // (по сезону), у пожизненных — одна.
    const rowsByAchievement = new Map<number, typeof awarded>();
    for (const row of awarded) {
      const list = rowsByAchievement.get(row.achievementId) ?? [];
      list.push(row);
      rowsByAchievement.set(row.achievementId, list);
    }

    const view: AchievementView[] = [];
    const newlyAwarded: AchievementRow[] = [];

    for (const ach of catalog) {
      const rows = rowsByAchievement.get(ach.id) ?? [];
      let awardedAt: string | null = null;
      let awardedSemester: string | null = null;

      if (ach.seasonal) {
        // Сезонная цель: «выдана» = выдана в ТЕКУЩЕМ сезоне; контур
        // текущего сезона. Выдачи прошлых сезонов — летопись /profile/me.
        // r.semester = Season.code (канонический после Э6; normalize —
        // страховка на случай легаси-строк, оставшихся вне свёртки).
        const currentRow = rows.find(
          (r) => normalizeSemesterCode(r.semester) === semester.code,
        );
        if (!currentRow && isRuleSatisfied(ach, stats)) {
          // Э6: снапшот порога (D14) — ruleParam на момент выдачи.
          const created = await this.achievements.award(
            userId,
            ach.id,
            semester.code,
            ach.ruleParam,
          );
          if (created) {
            awardedAt = new Date().toISOString();
            awardedSemester = semester.code;
            newlyAwarded.push(ach);
          }
        } else if (currentRow) {
          awardedAt = currentRow.awardedAt.toISOString();
          awardedSemester = currentRow.semester;
        }
      } else {
        // Пожизненная: одна выдача на пару (userId, achievementId).
        const already = rows[0];
        if (!already && isRuleSatisfied(ach, stats)) {
          const created = await this.achievements.award(userId, ach.id, null);
          if (created) {
            awardedAt = new Date().toISOString();
            newlyAwarded.push(ach);
          }
        } else if (already) {
          awardedAt = already.awardedAt.toISOString();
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
        rule: ach.rule,
        form: ach.form,
        tagline: ach.tagline,
        seasonal: ach.seasonal,
        achieved: awardedAt != null,
        awardedAt,
        semester: awardedSemester,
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
