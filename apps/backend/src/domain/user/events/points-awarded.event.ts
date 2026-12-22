import { DomainEvent } from "../../shared/domain-event";

/**
 * PointsAwarded — «пользователю начислены баллы» (B-024, диаграмма 2).
 *
 * Гарантия дорожной карты: после начисления баллов ВСЕГДА проверяется
 * уровень — LevelUpHandler подписан на это событие на уровне DI.
 *
 * Публикуется ScoringHandler'ом после транзакции начисления.
 */
export class PointsAwarded extends DomainEvent {
  constructor(
    /** Кому начислено (UUID, B-012). */
    readonly userId: string,
    /** Сколько баллов начислено. */
    readonly points: number,
    /** Новый баланс lifetimePoints (для проверки порога уровня). */
    readonly newLifetimeBalance: number,
    /** Бонусный процент уровня пользователя на момент начисления (B-016). */
    readonly levelBonusPercent: number,
    /** Начисление по правилу, учитываемому в бонусе физ-ры (B-016/B-017). */
    readonly appliesToPhysEd: boolean,
    /** Человекочитаемая причина (для уведомления и истории). */
    readonly reason: string,
  ) {
    super();
  }
}
