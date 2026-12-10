/**
 * Правила автоматической выдачи достижений (B-031, витрина профиля).
 *
 * Чистый домен: без NestJS/Prisma. Каждая ачивка из справочника несёт
 * правило (rule) + атомарный порог (ruleParam); факты активности
 * пользователя агрегирует репозиторий (AchievementsRepositoryPort.getStats).
 * Здесь только чистая оценка: выполнено ли правило и каков прогресс.
 *
 * Поддерживаемые правила (значения Achievement.rule):
 *   REACHED_LEVEL         — lifetimePoints ≥ ruleParam (порог уровня);
 *   ATTENDED_EVENTS       — посещено мероприятий ≥ ruleParam
 *                           (EventRegistration.status = 'attended');
 *   STUDY_EVENTS_ATTENDED — посещено учебно-научных мероприятий ≥ ruleParam
 *                           (тип события code = 'study');
 *   WINNER_COUNT          — побед (result = 'winner') ≥ ruleParam;
 *   MANUAL                — вручную (авто-выдача не применяется).
 */

/** Факты активности пользователя, нужные для оценки правил. */
export interface AchievementStats {
  /** Накоплено баллов за всё время (определяет уровень). */
  lifetimePoints: number;
  /** Посещено мероприятий (status = 'attended'). */
  attendedEvents: number;
  /** Посещено учебно-научных мероприятий (тип 'study'). */
  studyEventsAttended: number;
  /** Побед в мероприятиях (result = 'winner'). */
  winnerResults: number;
}

/** Минимальная форма ачивки, нужная для оценки правила. */
export interface AchievementRuleData {
  code: string;
  rule: string;
  ruleParam: number;
}

/** Прогресс к ачивке для ещё не полученных (витрина). */
export interface AchievementProgress {
  current: number;
  target: number;
  percent: number;
}

const isCountingRule = (rule: string) =>
  rule === "ATTENDED_EVENTS" ||
  rule === "STUDY_EVENTS_ATTENDED" ||
  rule === "WINNER_COUNT";

/** Текущее значение счётчика для правила (без порога). */
export const ruleCurrentValue = (
  achievement: AchievementRuleData,
  stats: AchievementStats,
): number => {
  switch (achievement.rule) {
    case "REACHED_LEVEL":
      return stats.lifetimePoints;
    case "ATTENDED_EVENTS":
      return stats.attendedEvents;
    case "STUDY_EVENTS_ATTENDED":
      return stats.studyEventsAttended;
    case "WINNER_COUNT":
      return stats.winnerResults;
    default:
      return 0;
  }
};

/** Правило выполнено — ачивку можно выдать. */
export const isRuleSatisfied = (
  achievement: AchievementRuleData,
  stats: AchievementStats,
): boolean => {
  if (!achievement.rule || achievement.rule === "MANUAL") {
    return false; // ручные ачивки синхронизатор не выдаёт
  }
  const target = Math.max(0, achievement.ruleParam);
  if (target === 0) {
    // Порог 0 у автоматических правил считаем выполненным сразу
    // (например, «Регистрация в клубе», REACHED_LEVEL 0).
    return true;
  }
  return ruleCurrentValue(achievement, stats) >= target;
};

/** Прогресс к ачивке: null для полученных/неподдерживаемых правил. */
export const ruleProgress = (
  achievement: AchievementRuleData,
  stats: AchievementStats,
): AchievementProgress | null => {
  const target = Math.max(0, achievement.ruleParam);
  if (target === 0) return null;
  if (
    !isCountingRule(achievement.rule) &&
    achievement.rule !== "REACHED_LEVEL"
  ) {
    return null;
  }
  const current = ruleCurrentValue(achievement, stats);
  return {
    current,
    target,
    percent: Math.min(100, Math.round((current / target) * 100)),
  };
};
