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
 * ПОСЛЕ ЭТАПА 6 (миграция 20261212111000): строковый код семестра
 * `UserAchievement.semester` заменён FK `seasonId` на справочник `Season`.
 * Контракт порта СОХРАНЁН: поле `semester` в строках и параметрах — это
 * КОД СЕЗОНА из справочника (`Season.code`, 'autumn_2026' | 'spring_2027');
 * репозиторий переводит код ↔ seasonId на границе БД, фронт и сервисы
 * профиля не меняются. Легаси-выдачи `summer_YYYY` уже свёрнуты в весну
 * миграцией Э6 — на чтение приходят только канонические коды.
 *
 * Уникальности (частичные, SQL-миграция Э6): пожизненная пара
 * (userId, achievementId) WHERE seasonId IS NULL — раз навсегда; сезонная
 * тройка (userId, achievementId, seasonId) — раз в сезон. Выдача
 * идемпотентна: повторная вставка (P2002) — «уже выдано», не ошибка.
 */

/**
 * Текущий сезон по справочнику Season (Э6: единственный источник границ —
 * БД, а не shared/semester.ts). Интервал полуоткрытый [from, to).
 */
export interface SeasonRef {
  id: number;
  /** Код: autumn_2026 | spring_2027. */
  code: string;
  /** «Осенний сезон 2026/27» — человекочитаемое имя из справочника. */
  name: string;
  from: Date;
  to: Date;
}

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
  /** Сезонная цель: сгорает с сезоном, выдаётся с seasonId. */
  seasonal: boolean;
}

/** Выданная ачивка (факт получения из UserAchievement). */
export interface AwardedAchievementRow {
  achievementId: number;
  /** Код ачивки справочника — для компактного ответа /profile/me. */
  code: string;
  awardedAt: Date;
  /**
   * КОД СЕЗОНА выдачи из справочника Season ('autumn_2025' | 'spring_2026';
   * легаси summer_YYYY свёрнуты в весну миграцией Э6). NULL — пожизненная.
   * У сезонных выдач НЕСКОЛЬКО строк — по одной на каждый сезон.
   */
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
  /** Сезонная цель (сгорает с концом сезона). */
  seasonal: boolean;
  achieved: boolean;
  awardedAt: string | null;
  /** Код сезона выдачи — только у сезонных (для пожизненных null). */
  semester: string | null;
  /** Прогресс к неполученной ачивке (null — если получена или неприменимо). */
  progress: AchievementProgress | null;
}

export interface AchievementsRepositoryPort {
  /** Весь справочник ачивок (с категориями), порядок — sortOrder. */
  findAll(): Promise<AchievementRow[]>;
  /** Выданные пользователю ачивки (код + дата + код сезона), в порядке получения. */
  findAwarded(userId: string): Promise<AwardedAchievementRow[]>;
  /**
   * Выдать ачивку. Идемпотентно: true — выдали сейчас, false — уже была
   * (нарушение частичной уникальности userId+achievementId[+seasonId]
   * съедается молча).
   * @param semester код СЕЗОНА из справочника (NULL — пожизненная);
   *        кода нет в Season — выдача не происходит, возвращается false
   *        (не фальсифицируем факт, B-007).
   * @param awardedTarget снапшот порога сезонной ачивки на момент выдачи
   *        (D14: порог правится только между сезонами, история держит
   *        значение, с которым выдали). Пишется только у сезонной выдачи.
   */
  award(
    userId: string,
    achievementId: number,
    semester?: string | null,
    awardedTarget?: number | null,
  ): Promise<boolean>;
  /** Агрегаты активности пользователя для оценки правил. */
  getStats(userId: string): Promise<AchievementStats>;
  /**
   * Текущий сезон из СПРАВОЧНИКА Season (единственный источник границ
   * после Э6): строка, накрывающая текущий момент. NULL — справочник
   * не накрывает «сегодня» (зазор между сезонами); вызывающий код
   * откатывается к shared/semester.ts.
   */
  findCurrentSeason(): Promise<SeasonRef | null>;
}
