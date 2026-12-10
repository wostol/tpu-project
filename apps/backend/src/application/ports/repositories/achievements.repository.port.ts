import type {
  AchievementProgress,
  AchievementStats,
} from "../../../domain/achievements/achievement-rules";

export type { AchievementStats, AchievementProgress };

/**
 * AchievementsRepositoryPort — порт витрины достижений (B-031).
 *
 * Справочник (Achievement + категории) читается целиком — витрина
 * показывает ВСЕ ачивки, полученные и неполученные, с прогрессом.
 * Выдача идемпотентна: повторная попытка по той же паре
 * (userId, achievementId) ничего не меняет (@@unique в БД).
 */

/** Строка справочника достижений (с кодом категории). */
export interface AchievementRow {
  id: number;
  code: string;
  title: string;
  description: string;
  /** Код категории: level | study | activity. */
  categoryCode: string;
  /** Человекочитаемая категория: «Уровни программы», «Учёба и наука»... */
  categoryName: string;
  /** Ключ иконки фронтенда (локальная карта иконок). */
  icon: string;
  color: string;
  sortOrder: number;
  rule: string;
  ruleParam: number;
}

/** Выданная ачивка (факт получения из UserAchievement). */
export interface AwardedAchievementRow {
  achievementId: number;
  /** Код ачивки справочника — для компактного ответа /profile/me. */
  code: string;
  awardedAt: Date;
}

/**
 * Элемент витрины достижений — контракт GET /profile/achievements
 * (справочник + личное состояние). В /profile/me НЕ отдаётся: там только
 * компактный список фактов получения [{code, awardedAt}].
 */
export interface AchievementView {
  id: number;
  code: string;
  title: string;
  description: string;
  category: string;
  categoryName: string;
  icon: string;
  color: string;
  achieved: boolean;
  awardedAt: string | null;
  /** Прогресс к неполученной ачивке (null — если получена или неприменимо). */
  progress: AchievementProgress | null;
}

export interface AchievementsRepositoryPort {
  /** Весь справочник ачивок (с категориями), порядок — sortOrder. */
  findAll(): Promise<AchievementRow[]>;
  /** Выданные пользователю ачивки (код + дата), в порядке получения. */
  findAwarded(userId: string): Promise<AwardedAchievementRow[]>;
  /**
   * Выдать ачивку. Идемпотентно: true — выдали сейчас, false — уже была
   * (нарушение уникальности userId+achievementId съедается молча).
   */
  award(userId: string, achievementId: number): Promise<boolean>;
  /** Агрегаты активности пользователя для оценки правил. */
  getStats(userId: string): Promise<AchievementStats>;
}
