import { ValidationDomainError } from "../shared/domain-error";

/**
 * UserAggregate — агрегат «Пользователь» (B-026).
 *
 * Инварианты:
 *   - totalPoints никогда не уходит в минус (spendPoints проверяет баланс);
 *   - lifetimePoints только растёт (awardPoints инкрементит оба поля);
 *   - physEdBonus только растёт (B-016);
 *   - изменение totalPoints/lifetimePoints БЕЗ записи в PointsHistory
 *     запрещено — методы агрегата сами создают запись истории.
 *
 * «Никто больше не имеет права напрямую писать в totalPoints» — все записи
 * баллов идут через awardPoints/spendPoints (дорожная карта B-026).
 */
export interface UserSnapshot {
  id: string;
  email: string;
  role: string;
  totalPoints: number;
  lifetimePoints: number;
  physEdBonus: number;
  currentLevelId: number | null;
}

/** Запись истории, которую агрегат требует создать при операции с баллами. */
export interface PointsHistoryRecord {
  points: number;
  reason: string;
  entryType: "points" | "purchase" | "phys_ed_bonus" | "refund";
}

export class UserAggregate {
  constructor(private readonly state: UserSnapshot) {}

  get id(): string {
    return this.state.id;
  }

  get email(): string {
    return this.state.email;
  }

  get role(): string {
    return this.state.role;
  }

  get totalPoints(): number {
    return this.state.totalPoints;
  }

  get lifetimePoints(): number {
    return this.state.lifetimePoints;
  }

  get physEdBonus(): number {
    return this.state.physEdBonus;
  }

  get currentLevelId(): number | null {
    return this.state.currentLevelId;
  }

  /**
   * Начислить баллы: totalPoints += n, lifetimePoints += n (задача 2:
   * покупка мерча не снижает уровень — уровень считается от lifetimePoints).
   * Возвращает запись для PointsHistory — персистит репозиторий в той же
   * транзакции.
   */
  awardPoints(points: number, reason: string): PointsHistoryRecord {
    this.assertPositive(points, "points");
    this.state.totalPoints += points;
    this.state.lifetimePoints += points;
    return { points, reason, entryType: "points" };
  }

  /**
   * Списать баллы (покупка в магазине). Инвариант: баланс не уходит в минус.
   */
  spendPoints(points: number, reason: string): PointsHistoryRecord {
    this.assertPositive(points, "points");
    if (this.state.totalPoints < points) {
      throw new ValidationDomainError(
        "Недостаточно баллов для оформления заказа",
      );
    }
    this.state.totalPoints -= points;
    // lifetimePoints НЕ трогаем — уровень не должен падать от покупок.
    return { points: -points, reason, entryType: "purchase" };
  }

  /**
   * Вернуть баллы (отмена/возврат заказа, B-020 + Э1: entryType='refund'
   * — по нему считаются возвраты в отчётах баллов).
   */
  refundPoints(points: number, reason: string): PointsHistoryRecord {
    this.assertPositive(points, "points");
    this.state.totalPoints += points;
    return { points, reason, entryType: "refund" };
  }

  /**
   * B-016: увеличить накопленный бонус по физ-ре. Возвращает запись для
   * PointsHistory с entryType='phys_ed_bonus' (по нему считается экспорт
   * за семестр, B-022).
   */
  addPhysEdBonus(bonus: number, reason: string): PointsHistoryRecord {
    this.assertPositive(bonus, "бонус");
    this.state.physEdBonus += bonus;
    return { points: bonus, reason, entryType: "phys_ed_bonus" };
  }

  /** B-019: зафиксировать текущий уровень (делает LevelUpHandler). */
  changeLevel(levelId: number | null): void {
    this.state.currentLevelId = levelId;
  }

  private assertPositive(value: number, what: string): void {
    if (!Number.isFinite(value) || value <= 0) {
      throw new ValidationDomainError(
        `Значение «${what}» должно быть положительным числом`,
      );
    }
  }
}
