/**
 * Unit-тесты semesterOfDate (Г-4 контракта «Мои мероприятия»).
 *
 * Правило — то же, что у currentSemester и фронтовского зеркала
 * trophySeasons.js: осень 1.09–31.01, весна 1.02–31.08 (июль и август —
 * в весеннем семестре), январь — зимняя сессия ОСЕННЕГО семестра прошлого
 * года. Коды сезонов должны совпадать с ключами trophySeasons.js:
 * autumn_YYYY / spring_YYYY.
 */
import {
  currentSemester,
  semesterOfDate,
  semesterRangeByCode,
} from "./semester";

describe("semesterOfDate (Г-4: сезон в ответе /events/my)", () => {
  it("сентябрь–декабрь — осенний семестр текущего года", () => {
    expect(semesterOfDate(new Date(Date.UTC(2025, 8, 1))).code).toBe(
      "autumn_2025",
    );
    expect(semesterOfDate(new Date(Date.UTC(2025, 11, 31))).code).toBe(
      "autumn_2025",
    );
  });

  it("январь — продолжение осени прошлого года (зимняя сессия)", () => {
    expect(semesterOfDate(new Date(Date.UTC(2026, 0, 15))).code).toBe(
      "autumn_2025",
    );
    expect(semesterOfDate(new Date(Date.UTC(2026, 0, 31))).label).toBe(
      "Осенний семестр 2025/26",
    );
  });

  it("февраль–август — весенний семестр (июль и август — в весне)", () => {
    expect(semesterOfDate(new Date(Date.UTC(2026, 1, 1))).code).toBe(
      "spring_2026",
    );
    expect(semesterOfDate(new Date(Date.UTC(2026, 6, 15))).code).toBe(
      "spring_2026",
    );
    expect(semesterOfDate(new Date(Date.UTC(2026, 7, 31))).code).toBe(
      "spring_2026",
    );
  });

  it("label осени — сквозной учебный год, весны — календарный", () => {
    expect(semesterOfDate(new Date(Date.UTC(2025, 9, 1))).label).toBe(
      "Осенний семестр 2025/26",
    );
    expect(semesterOfDate(new Date(Date.UTC(2026, 4, 1))).label).toBe(
      "Весенний семестр 2026",
    );
  });

  it("диапазон сезона накрывает дату (сентябрь и март)", () => {
    const autumn = semesterOfDate(new Date(Date.UTC(2025, 9, 10)));
    expect(autumn.from.getTime()).toBe(
      semesterRangeByCode("autumn_2025").from.getTime(),
    );
    expect(autumn.to.getTime()).toBe(
      semesterRangeByCode("autumn_2025").to.getTime(),
    );
    const spring = semesterOfDate(new Date(Date.UTC(2026, 2, 10)));
    expect(spring.code).toBe("spring_2026");
  });

  it("currentSemester делегирует semesterOfDate (рефактор без смены правила)", () => {
    const now = new Date();
    expect(currentSemester(now).code).toBe(semesterOfDate(now).code);
    expect(currentSemester(now).label).toBe(semesterOfDate(now).label);
  });

  it("коды совпадают с фронт-зеркалом trophySeasons.js (ключи группировок)", () => {
    // trophySeasons.js: month>=8 → autumn_YYYY; month===0 → autumn_(YYYY-1);
    // иначе spring_YYYY. Проверяем обе стороны границы.
    for (const [d, code] of [
      ["2025-09-01", "autumn_2025"],
      ["2026-01-31", "autumn_2025"],
      ["2026-02-01", "spring_2026"],
      ["2026-08-31", "spring_2026"],
      ["2026-09-01", "autumn_2026"],
    ] as const) {
      expect(semesterOfDate(new Date(d)).code).toBe(code);
    }
  });
});
