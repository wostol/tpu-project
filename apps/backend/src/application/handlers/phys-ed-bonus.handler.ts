import { Injectable, Logger } from "@nestjs/common";

/**
 * PhysEdBonusHandler — расчёт бонуса по физической культуре (B-016, B-024).
 *
 * ТЗ D.01.03/FA.03.03, LR7 2.2 п.6: X% физра-eligible части начисления
 * дублируются в бонус по физ-ре, где X = bonusPercent текущего уровня
 * пользователя (уровень — на момент начисления, ДО возможного level-up).
 *
 * Физра-eligible часть (physEdPoints) считает доменный ScoringService:
 * базовые баллы правила масштаба (dorm/inst — нет, univ — частично,
 * top — да, LR7 C.03.01.01) + ролевые бонусы (капитан/номинация/
 * сборная), которые зачитываются независимо от масштаба.
 *
 * По диаграмме 2 — отдельный класс «увеличивает physEdBonus». Здесь
 * вызывается синхронно из транзакции MarkAttendanceUseCase (B-018
 * включает physEdBonus в атомарную транзакцию). Отдельный класс —
 * для изолированного тестирования.
 *
 * Увеличение поля — ТОЛЬКО через UserAggregate.addPhysEdBonus (B-026:
 * никто не пишет в поля пользователя напрямую мимо агрегата).
 */
@Injectable()
export class PhysEdBonusHandler {
  private readonly logger = new Logger(PhysEdBonusHandler.name);

  /**
   * @param physEdPoints часть начисления, зачитываемая в физ-ру
   * @param levelBonusPercent бонусный % уровня пользователя (B-016)
   * @returns бонус (0 — если не применимо)
   */
  computeBonus(physEdPoints: number, levelBonusPercent: number): number {
    if (levelBonusPercent <= 0 || physEdPoints <= 0) {
      return 0;
    }
    const bonus = Math.round((physEdPoints * levelBonusPercent) / 100);
    this.logger.debug(
      `physEdBonus: ${physEdPoints} × ${levelBonusPercent}% = ${bonus}`,
    );
    return bonus;
  }
}
