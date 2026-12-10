import { DomainEvent } from "../../shared/domain-event";

/**
 * AchievementAwarded — «пользователь получил достижение» (B-031, B-024).
 *
 * Публикуется SyncAchievementsUseCase'ом, когда синхронизация выдала
 * НОВУЮ ачивку (правило впервые выполнено, строки в UserAchievement не было).
 * На событие подписан NotificationHandler — уведомление пользователю.
 */
export class AchievementAwarded extends DomainEvent {
  constructor(
    readonly userId: string,
    /** Код ачивки из справочника (level_bronze, zavsegdatay, ...). */
    readonly code: string,
    readonly title: string,
    readonly description: string,
  ) {
    super();
  }
}
