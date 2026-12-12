/*
 * Сезоны коллекции трофеев — зеркало бэкендовского shared/semester.ts.
 *
 * «Куда падает лето» зафиксировано в ОДНОМ месте — apps/backend/src/
 * shared/semester.ts (решение владельца продукта, 2026-12-12): июль и
 * август учитываются в ВЕСЕННЕМ семестре. Два сезона в году:
 *   осень  — 1 сент. … 31 янв. («Осень 2025/26», учебный год);
 *   весна  — 1 фев. … 31 авг. («Весна 2026»).
 * Отдельного ряда «Лето» больше нет: летние старты — часть весенней
 * летописи. Этот модуль повторяет то же правило на фронте, чтобы полка
 * и бэкенд считали сезон одинаково.
 *
 * Легаси-коды семестра 'summer_YYYY' (выдачи сезонных трофеев до
 * свёртки) seasonOfSemesterCode относит к весне того же года.
 *
 * Используется только вкладкой «Достижения» (коллекция трофеев).
 */

/** Сезон коллекции: ключ = машинный код семестра ('autumn_2025' и т.п.). */
export const seasonOfDate = (iso) => {
  const d = new Date(iso);
  const year = Number.isNaN(d.getTime())
    ? new Date().getFullYear()
    : d.getFullYear();
  const month = Number.isNaN(d.getTime())
    ? new Date().getMonth()
    : d.getMonth();

  if (month >= 8) {
    return {
      key: `autumn_${year}`,
      kind: "autumn",
      title: `Осень ${year}/${String((year + 1) % 100).padStart(2, "0")}`,
      period: "1 сент. — 31 янв.",
      year,
    };
  }
  if (month === 0) {
    return {
      key: `autumn_${year - 1}`,
      kind: "autumn",
      title: `Осень ${year - 1}/${String(year % 100).padStart(2, "0")}`,
      period: "1 сент. — 31 янв.",
      year: year - 1,
    };
  }
  // Февраль–август: весна (июль и август — в весеннем семестре).
  return {
    key: `spring_${year}`,
    kind: "spring",
    title: `Весна ${year}`,
    period: "1 фев. — 31 авг.",
    year,
  };
};

/** Сезон по коду семестра из UserAchievement.semester ('autumn_2025'). */
export const seasonOfSemesterCode = (code) => {
  const match = /^(autumn|spring|summer)_(\d{4})$/.exec(String(code || ""));
  if (!match) return null;
  const [, kind, yearStr] = match;
  const year = parseInt(yearStr, 10);
  if (kind === "autumn") {
    return {
      key: `autumn_${year}`,
      kind: "autumn",
      title: `Осень ${year}/${String((year + 1) % 100).padStart(2, "0")}`,
      period: "1 сент. — 31 янв.",
      year,
    };
  }
  // spring — как есть; легаси summer — та же весна того же года.
  return {
    key: `spring_${year}`,
    kind: "spring",
    title: `Весна ${year}`,
    period: "1 фев. — 31 авг.",
    year,
  };
};

/** Текущий сезон (по текущей дате). */
export const currentSeason = () => seasonOfDate(new Date().toISOString());

/** Следующий сезон: осень N → весна N+1; весна N → осень N. */
export const nextSeasonAfter = (season) => {
  if (!season) return null;
  if (season.kind === "autumn") {
    return {
      key: `spring_${season.year + 1}`,
      kind: "spring",
      title: `Весна ${season.year + 1}`,
      period: "1 фев. — 31 авг.",
      year: season.year + 1,
    };
  }
  return {
    key: `autumn_${season.year}`,
    kind: "autumn",
    title: `Осень ${season.year}/${String((season.year + 1) % 100).padStart(2, "0")}`,
    period: "1 сент. — 31 янв.",
    year: season.year,
  };
};

/** Предыдущий сезон: весна N → осень N-1; осень N → весна N. */
export const prevSeasonBefore = (season) => {
  if (!season) return null;
  if (season.kind === "spring") {
    return {
      key: `autumn_${season.year - 1}`,
      kind: "autumn",
      title: `Осень ${season.year - 1}/${String(season.year % 100).padStart(2, "0")}`,
      period: "1 сент. — 31 янв.",
      year: season.year - 1,
    };
  }
  return {
    key: `spring_${season.year}`,
    kind: "spring",
    title: `Весна ${season.year}`,
    period: "1 фев. — 31 авг.",
    year: season.year,
  };
};

/*
 * Ряды коллекции: от текущего сезона вниз до самого раннего сезона фактов.
 * Сезоны без фактов не показываются («рядов-вдов» не плодим).
 */
export const seasonRows = (earliestSeasonKey) => {
  const rows = [];
  let cursor = currentSeason();
  if (!earliestSeasonKey) return [cursor];
  const guard = 24; // страховка от бесконечного цикла
  let i = 0;
  while (i < guard) {
    rows.push(cursor);
    if (cursor.key === earliestSeasonKey) break;
    cursor = prevSeasonBefore(cursor);
    i += 1;
  }
  return rows;
};

/* Плюрализация: «трофей / трофея / трофеев». */
export const pluralizeNoun = (n, forms) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return forms[2];
  if (m10 === 1) return forms[0];
  if (m10 >= 2 && m10 <= 4) return forms[1];
  return forms[2];
};
