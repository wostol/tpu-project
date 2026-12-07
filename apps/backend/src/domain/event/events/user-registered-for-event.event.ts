import { DomainEvent } from "../../shared/domain-event";

/**
 * UserRegisteredForEvent — «пользователь записался на мероприятие» (B-024).
 *
 * Публикуется RegisterForEventUseCase. NotificationHandler создаёт
 * in-app уведомление «Регистрация подтверждена» (ТЗ FA.03.03).
 */
export class UserRegisteredForEvent extends DomainEvent {
  constructor(
    readonly userId: string,
    readonly eventId: number,
    readonly eventTitle: string,
    readonly registrationType: "participant" | "fan",
    readonly isCaptain: boolean,
  ) {
    super();
  }
}
