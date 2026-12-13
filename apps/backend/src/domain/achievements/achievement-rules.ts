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
 *   STUDY_EVENTS_ATTENDED — НЕ СИДИРУЕТСЯ (учёба вне зала славы полки
 *                           трофеев); правило остаётся в домене — нулевая
 *                           стоимость, ни одна строка каталога его не
 *                           использует (иначе фейк, с которым воюет B-007);
 *   WINNER_COUNT          — побед (result = 'winner') ≥ ruleParam;
 *   PODIUM_COUNT          — призовых мест (result = 'prize' | 'winner') ≥ ruleParam;
 *   TOP_WINNER_COUNT      — побед в топ-турнирах (Event.tier = 'top') ≥ ruleParam
 *                           («Кубок турнира» — крупный якорь ряда);
 *   SEASON_ATTENDED       — стартов за ТЕКУЩИЙ сезон ≥ ruleParam
 *                           (сезонная цель: сгорает с концом сезона,
 *                           выдача — с UserAchievement.seasonId);
 *   SEASON_WINNER_COUNT   — ПОБЕД в текущем сезоне ≥ ruleParam
 *                           (Э6, план §3.9: «чемпион сезона», порог 1 —
 *                           кубок достаётся за победу в сезоне);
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
  /** Призовых мест (result = 'prize' или 'winner'). */
  podiumResults: number;
  /** Побед в топ-турнирах (result = 'winner' и Event.tier = 'top'). */
  topWinnerResults: number;
  /** Посещено мероприятий в ТЕКУЩЕМ сезоне (Season, Э6). */
  attendedThisSemester: number;
  /** Побед в ТЕКУЩЕМ сезоне (result='winner', дата события в сезоне). */
  winnerResultsThisSemester: number;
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
  rule === "WINNER_COUNT" ||
  rule === "PODIUM_COUNT" ||
  rule === "TOP_WINNER_COUNT" ||
  rule === "SEASON_ATTENDED" ||
  rule === "SEASON_WINNER_COUNT";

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
    case "PODIUM_COUNT":
      return stats.podiumResults;
    case "TOP_WINNER_COUNT":
      return stats.topWinnerResults;
    case "SEASON_ATTENDED":
      return stats.attendedThisSemester;
    case "SEASON_WINNER_COUNT":
      return stats.winnerResultsThisSemester;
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
    // (например, «Клуб открыт», REACHED_LEVEL 0).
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
