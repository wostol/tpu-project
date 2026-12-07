import { Injectable, Logger } from "@nestjs/common";

/**
 * PhysEdBonusHandler — расчёт бонуса по физической культуре (B-016, B-024).
 *
 * ТЗ D.01.03/FA.03.03: X% баллов с мероприятий дублируются в бонус по
 * физ-ре, где X = bonusPercent текущего уровня пользователя (уровень —
 * на момент начисления, ДО возможного level-up).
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
   * @param points     начисленные баллы по событию
   * @param appliesToPhysEd правило начисления учитывается в бонусе (B-017)
   * @param levelBonusPercent бонусный % уровня пользователя (B-016)
   * @returns бонус (0 — если не применимо)
   */
  computeBonus(
    points: number,
    appliesToPhysEd: boolean,
    levelBonusPercent: number,
  ): number {
    if (!appliesToPhysEd || levelBonusPercent <= 0 || points <= 0) {
      return 0;
    }
    const bonus = Math.round((points * levelBonusPercent) / 100);
    this.logger.debug(
      `physEdBonus: ${points} × ${levelBonusPercent}% = ${bonus}`,
    );
    return bonus;
  }
}
