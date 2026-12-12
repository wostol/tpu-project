import type {
  AchievementProgress,
  AchievementStats,
} from "../../../domain/achievements/achievement-rules";

export type { AchievementStats, AchievementProgress };

/** Форма предмета на полке трофеев (schema: enum AchievementForm). */
export type AchievementForm = "cup" | "medal" | "badge" | "plaque";

/**
 * AchievementsRepositoryPort — порт витрины достижений (B-031).
 *
 * Справочник (Achievement + категории) читается целиком — витрина
 * показывает ВСЕ ачивки, полученные и неполученные, с прогрессом.
 * Выдача идемпотентна: пожизненная пара (userId, achievementId) —
 * уникальна всегда; сезонная тройка (userId, achievementId, semester) —
 * уникальна в рамках семестра («чемпион сезона» стоит на полке каждого
 * сезона своим экземпляром). Оба индекса — частичные, см. миграцию
 * ..._trophy_shelf_seasons.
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
  /** Силуэт предмета на полке: cup | medal | badge | plaque. */
  form: AchievementForm;
  /** Короткая строка таблички («Первая победа в карьере»). */
  tagline: string | null;
  /** Сезонная цель: сгорает с семестром, выдаётся с semester. */
  seasonal: boolean;
}

/** Выданная ачивка (факт получения из UserAchievement). */
export interface AwardedAchievementRow {
  achievementId: number;
  /** Код ачивки справочника — для компактного ответа /profile/me. */
  code: string;
  awardedAt: Date;
  /** Код семестра выдачи ('autumn_2025' | 'spring_2026');
   *  легаси summer_YYYY при чтении относится к весне того же года
   *  (normalizeSemesterCode, см. shared/semester.ts).
   *  NULL — пожизненная ачивка. У сезонных выдач бывает НЕСКОЛЬКО строк
   *  (по одной на каждый сезон). */
  semester: string | null;
}

/**
 * Элемент витрины достижений — контракт GET /profile/achievements
 * (справочник + личное состояние). В /profile/me НЕ отдаётся: там только
 * компактный список фактов получения [{code, awardedAt, semester}].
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
  /** Правило выдачи — фронт формулирует близость («осталось 4 старта»). */
  rule: string;
  /** Силуэт предмета на полке: cup | medal | badge | plaque. */
  form: AchievementForm;
  /** Короткая строка таблички. */
  tagline: string | null;
  /** Сезонная цель (сгорает с семестром). */
  seasonal: boolean;
  achieved: boolean;
  awardedAt: string | null;
  /** Семестр выдачи — только у сезонных (для пожизненных null). */
  semester: string | null;
  /** Прогресс к неполученной ачивке (null — если получена или неприменимо). */
  progress: AchievementProgress | null;
}

export interface AchievementsRepositoryPort {
  /** Весь справочник ачивок (с категориями), порядок — sortOrder. */
  findAll(): Promise<AchievementRow[]>;
  /** Выданные пользователю ачивки (код + дата + семестр), в порядке получения. */
  findAwarded(userId: string): Promise<AwardedAchievementRow[]>;
  /**
   * Выдать ачивку. Идемпотентно: true — выдали сейчас, false — уже была
   * (нарушение уникальности userId+achievementId[+semester] съедается молча).
   * semester — код семестра выдачи для сезонных (NULL — пожизненная).
   */
  award(
    userId: string,
    achievementId: number,
    semester?: string | null,
  ): Promise<boolean>;
  /** Агрегаты активности пользователя для оценки правил. */
  getStats(userId: string): Promise<AchievementStats>;
}
