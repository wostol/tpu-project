/**
 * Учебные семестры ТПУ (LR7: FA.06.02, P.03.01, I.06.01).
 *
 * Семестр — период:
 *   autumn_2025  → 2025-09-01 .. 2026-01-31
 *   spring_2026  → 2026-02-01 .. 2026-06-30
 *
 * «Текущий» семестр на произвольную дату:
 *   сен–дек  → autumn текущего года;
 *   янв      → autumn предыдущего года (зимняя сессия);
 *   фев–июн  → spring текущего года;
 *   июл–авг  → spring текущего года (каникулы относятся к закончившемуся
 *              весеннему семестру — его отчёты всё ещё актуальны).
 *
 * Используется:
 *   - ReportsService (B-022, экспорт кафедре ФФК) — по коду семестра;
 *   - ProfileService (/profile/me) — «бонус по физкультуре, накоплено
 *     за семестр» (I.06.01) для текущего семестра.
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

/** Диапазон семестра по коду autumn_YYYY / spring_YYYY. */
export function semesterRangeByCode(code: string): SemesterRange {
  const match = /^(autumn|spring)_(\d{4})$/.exec(code ?? "");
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
  return {
    from: new Date(Date.UTC(year, 1, 1)),
    to: new Date(Date.UTC(year, 6, 1)),
  };
}

/** Текущий семестр относительно даты now (по умолчанию — сейчас). */
export function currentSemester(now: Date = new Date()): SemesterInfo {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth(); // 0 = январь

  // Сентябрь–декабрь: осенний семестр текущего года.
  if (month >= 8) {
    const { from, to } = semesterRangeByCode(`autumn_${year}`);
    return {
      code: `autumn_${year}`,
      label: `Осенний семестр ${year}/${String((year + 1) % 100).padStart(2, "0")}`,
      from,
      to,
    };
  }
  // Январь: продолжение осеннего семестра прошлого года (сессия).
  if (month === 0) {
    const { from, to } = semesterRangeByCode(`autumn_${year - 1}`);
    return {
      code: `autumn_${year - 1}`,
      label: `Осенний семестр ${year - 1}/${String(year % 100).padStart(2, "0")}`,
      from,
      to,
    };
  }
  // Февраль–август: весенний семестр текущего года (июль–август —
  // каникулы после его окончания, семестр не меняется).
  const { from, to } = semesterRangeByCode(`spring_${year}`);
  return {
    code: `spring_${year}`,
    label: `Весенний семестр ${year}`,
    from,
    to,
  };
}
