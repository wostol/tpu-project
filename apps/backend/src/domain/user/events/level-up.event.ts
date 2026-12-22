import { DomainEvent } from "../../shared/domain-event";

/**
 * LevelUp — «пользователь перешёл на новый уровень» (B-019, B-024).
 *
 * Публикуется LevelUpHandler'ом после записи LevelHistory, выдачи призов
 * (AwardedPrize) и обновления User.currentLevelId. На событие подписан
 * NotificationHandler (уведомление пользователю, ТЗ FA.04.03).
 */
export class LevelUp extends DomainEvent {
  constructor(
    readonly userId: string,
    /** Уровень, с которого перешли (null — если не был определён). */
    readonly fromLevelId: number | null,
    readonly toLevelId: number,
    readonly toLevelName: string,
    /** Приз(ы) за достигнутые уровни, если выданы. */
    readonly prizes: string[],
    /** Баланс lifetimePoints на момент перехода. */
    readonly points: number,
  ) {
    super();
  }
}
