/**
 * Учебные семестры ТПУ (LR7: FA.06.02, P.03.01, I.06.01) + полка трофеев.
 *
 * Семестр — период:
 *   autumn_2025  → 2025-09-01 .. 2026-01-31
 *   spring_2026  → 2026-02-01 .. 2026-08-31   (июль и август — в весеннем
 *                                              семестре: решение владельца
 *                                              продукта, 2026-12-12)
 *
 * «Куда падает лето» зафиксировано ЗДЕСЬ — в одном месте: и полка трофеев
 * (apps/user-site, trophySeasons.js — зеркало), и сезонные выдачи
 * UserAchievement.semester, и подсчёт бонуса физ-ры за семестр считают
 * сезон одинаково. Летнего семестра как отдельной сущности больше нет:
 * два сезона в году — осень (сент.–янв.) и весна (февр.–авг.).
 *
 * Легаси-коды `summer_YYYY` (выдачи до свёртки, migration 2026-12-10)
 * остаются читаемыми: semesterRangeByCode их знает, а normalizeSemesterCode
 * относит их к весеннему семестру того же года — полка и синхронизатор
 * считают их строками весны.
 *
 * Используется:
 *   - ProfileService (/profile/me) — «бонус по физкультуре, накоплено
 *     за семестр» (I.06.01) для текущего семестра;
 *   - AchievementsRepository/синхронизатор (B-031) — семестр выдачи сезонных
 *     трофеев и подсчёт SEASON_ATTENDED за текущий семестр.
 */

export interface SemesterRange {
  from: Date;
  to: Date;
}

export interface SemesterInfo extends SemesterRange {
  /** Машинный код: autumn_2025 / spring_2026. */
  code: string;
  /** Человекочитаемо: «Осенний семестр 2025/26». */
  label: string;
}

/** Диапазон семестра по коду autumn_YYYY / spring_YYYY (legacy: summer_YYYY). */
export function semesterRangeByCode(code: string): SemesterRange {
  const match = /^(autumn|spring|summer)_(\d{4})$/.exec(code ?? "");
  if (!match) {
    throw new Error(
      "Некорректный семестр: ожидается autumn_2025 или spring_2026",
    );
  }
  const [, season, yearStr] = match;
  const year = parseInt(yearStr, 10);
  if (season === "autumn") {
    return {
      from: new Date(Date.UTC(year, 8, 1)),
      to: new Date(Date.UTC(year + 1, 1, 1)),
    };
  }
  // Весна: 1 февраля … 31 августа (июль–август — в весеннем семестре).
  // Легаси summer_YYYY — то же окно: свёртка «лето в весну» по датам.
  return {
    from: new Date(Date.UTC(year, 1, 1)),
    to: new Date(Date.UTC(year, 8, 1)),
  };
}

/**
 * Нормализация кода семестра: легаси-коды `summer_YYYY` (выдачи сезонных
 * трофеев до свёртки лета в весну) относятся к `spring_YYYY` того же года.
 * Современные коды проходят как есть.
 */
export function normalizeSemesterCode(
  code: string | null | undefined,
): string | null {
  const match = /^(summer)_(\d{4})$/.exec(code ?? "");
  if (!match) return code ?? null;
  return `spring_${match[2]}`;
}

/** Текущий семестр относительно даты now (по умолчанию — сейчас). */
export function currentSemester(now: Date = new Date()): SemesterInfo {
  return semesterOfDate(now);
}

/**
 * Семестр ПРОИЗВОЛЬНОЙ даты — то же правило, что у currentSemester
 * (Г-4 контракта «Мои мероприятия»): осень 1.09–31.01, весна 1.02–31.08,
 * январь — продолжение осени прошлого года (зимняя сессия). Используется
 * EventsQueryService для season в ответе API (сезон по startDate события):
 * фронт читает season.code — то же значение, что давало зеркало
 * trophySeasons.js, но теперь из единого источника правила.
 */
export function semesterOfDate(at: Date): SemesterInfo {
  const year = at.getUTCFullYear();
  const month = at.getUTCMonth(); // 0 = январь

  // Сентябрь–декабрь: осенний семестр текущего года.
  if (month >= 8) {
    return semesterByCode(`autumn_${year}`);
  }
  // Январь: продолжение осеннего семестра прошлого года (зимняя сессия).
  if (month === 0) {
    return semesterByCode(`autumn_${year - 1}`);
  }
  // Февраль–август: весенний семестр текущего года (июль и август — в весне).
  return semesterByCode(`spring_${year}`);
}

/** SemesterInfo по машинному коду autumn_YYYY / spring_YYYY. */
function semesterByCode(code: string): SemesterInfo {
  const { from, to } = semesterRangeByCode(code);
  const match = /^(autumn|spring|summer)_(\d{4})$/.exec(code);
  const year = match ? parseInt(match[2], 10) : NaN;
  const label =
    match?.[1] === "autumn"
      ? `Осенний семестр ${year}/${String((year + 1) % 100).padStart(2, "0")}`
      : `Весенний семестр ${year}`;
  return { code, label, from, to };
}
