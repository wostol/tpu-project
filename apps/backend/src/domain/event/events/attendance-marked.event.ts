import { DomainEvent } from "../../shared/domain-event";

/** Одна запись отметки присутствия (B-018). */
export interface AttendanceEntry {
  userId: string;
  isPresent: boolean;
  result?: "participation" | "prize" | "winner";
  isCaptain?: boolean;
  hasNomination?: boolean;
  isInUniversityTeam?: boolean;
}

/**
 * AttendanceMarked — «админ отметил присутствие» (B-024, диаграмма 2).
 *
 * Публикуется MarkAttendanceUseCase'ом после транзакции отметки.
 * ScoringHandler подписан на это событие: считает баллы по матрице
 * (B-017) и публикует PointsAwarded.
 */
export class AttendanceMarked extends DomainEvent {
  constructor(
    readonly eventId: number,
    readonly eventTitle: string,
    readonly markedBy: string,
    readonly entries: AttendanceEntry[],
  ) {
    super();
  }
}
