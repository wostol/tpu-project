/**
 * Unit-тесты ScoringService (I-004: «все комбинации типа/результата/бонусов»).
 *
 * ScoringService — чистый домен (без Nest/Prisma), поэтому тестируется
 * напрямую: конструируем правила, проверяем матрицу ТЗ табл. 19 и
 * бонусы капитана/номинации/сборной.
 */
import { ScoringService, ScoringInput } from "./scoring.service";
import { ScoringRule } from "./scoring-rule.entity";
import { ValidationDomainError } from "../shared/domain-error";

/** Правила, как их сидарит prisma/seed.ts (матрица ТЗ табл. 19). */
const seededRules = [
  new ScoringRule({
    tier: "dorm",
    result: "participation",
    basePoints: 20,
    appliesToPhysEd: true,
  }),
  new ScoringRule({
    tier: "dorm",
    result: "prize",
    basePoints: 30,
    appliesToPhysEd: true,
  }),
  new ScoringRule({
    tier: "dorm",
    result: "winner",
    basePoints: 40,
    appliesToPhysEd: true,
  }),
  new ScoringRule({
    tier: "inst",
    result: "participation",
    basePoints: 30,
    appliesToPhysEd: true,
  }),
  new ScoringRule({
    tier: "inst",
    result: "prize",
    basePoints: 40,
    appliesToPhysEd: true,
  }),
  new ScoringRule({
    tier: "inst",
    result: "winner",
    basePoints: 50,
    appliesToPhysEd: true,
  }),
  new ScoringRule({
    tier: "univ",
    result: "participation",
    basePoints: 45,
    appliesToPhysEd: true,
  }),
  new ScoringRule({
    tier: "univ",
    result: "prize",
    basePoints: 65,
    appliesToPhysEd: true,
  }),
  new ScoringRule({
    tier: "univ",
    result: "winner",
    basePoints: 90,
    appliesToPhysEd: true,
  }),
  new ScoringRule({
    tier: "top",
    result: "participation",
    basePoints: 90,
    appliesToPhysEd: true,
  }),
  new ScoringRule({
    tier: "top",
    result: "prize",
    basePoints: 130,
    appliesToPhysEd: true,
  }),
  new ScoringRule({
    tier: "top",
    result: "winner",
    basePoints: 170,
    appliesToPhysEd: true,
  }),
];

const base: ScoringInput = {
  tier: "univ",
  result: "winner",
  isCaptain: false,
  hasNomination: false,
  isInUniversityTeam: false,
};

describe("ScoringService.calculate", () => {
  let service: ScoringService;

  beforeEach(() => {
    service = new ScoringService(seededRules);
  });

  it("база из правила (правило найдено, fromRule=true)", () => {
    const out = service.calculate(base);
    expect(out.points).toBe(90);
    expect(out.basePoints).toBe(90);
    expect(out.bonusPoints).toBe(0);
    expect(out.fromRule).toBe(true);
    expect(out.appliesToPhysEd).toBe(true);
  });

  it.each([
    ["dorm", "participation", 20],
    ["dorm", "prize", 30],
    ["dorm", "winner", 40],
    ["inst", "participation", 30],
    ["inst", "prize", 40],
    ["inst", "winner", 50],
    ["univ", "participation", 45],
    ["univ", "prize", 65],
    ["univ", "winner", 90],
    ["top", "participation", 90],
    ["top", "prize", 130],
    ["top", "winner", 170],
  ])("матрица ТЗ табл.19: %s/%s → %d", (tier, result, expected) => {
    const out = service.calculate({ ...base, tier, result });
    expect(out.basePoints).toBe(expected);
  });

  it.each([
    ["isCaptain", 30],
    ["hasNomination", 70],
    ["isInUniversityTeam", 100],
  ])("бонус %s добавляется к базе", (flag, bonus) => {
    const out = service.calculate({ ...base, [flag]: true });
    expect(out.bonusPoints).toBe(bonus);
    expect(out.points).toBe(90 + bonus);
  });

  it("все три бонуса одновременно: 90 + 30 + 70 + 100 = 290", () => {
    const out = service.calculate({
      ...base,
      isCaptain: true,
      hasNomination: true,
      isInUniversityTeam: true,
    });
    expect(out.points).toBe(290);
    expect(out.bonusPoints).toBe(200);
  });

  it("фолбэк-матрица, когда правила не сидачены (пустой список)", () => {
    const empty = new ScoringService([]);
    const out = empty.calculate(base);
    expect(out.points).toBe(90);
    expect(out.fromRule).toBe(false);
    expect(out.appliesToPhysEd).toBe(false);
  });

  it("неизвестный масштаб → ValidationDomainError", () => {
    expect(() => service.calculate({ ...base, tier: "mars" })).toThrow(
      ValidationDomainError,
    );
  });

  it("неизвестный результат → ValidationDomainError", () => {
    expect(() => service.calculate({ ...base, result: "random" })).toThrow(
      ValidationDomainError,
    );
  });
});
