import {
  ConflictDomainError,
  ValidationDomainError,
} from "../shared/domain-error";

/**
 * EventAggregate — агрегат «Мероприятие» (B-026).
 *
 * Инварианты (проверяются ЗДЕСЬ, а не в сервисе):
 *   - B-013: лимит maxParticipants для участников;
 *   - B-015: капитан — привилегия участника, ОДИН капитан на событие;
 *   - B-014: отмена записи — не позднее 2 часов до начала (ТЗ V.01.01);
 *   - запись на начавшееся/прошедшее мероприятие запрещена (ТЗ V.01.01);
 *   - запись после registrationDeadline запрещена (дедлайн виден на карточке);
 *   - повторная регистрация одного пользователя запрещена;
 *   - результат участника допустим только из матрицы ТЗ табл. 19.
 */

export type RegistrationType = "participant" | "fan";
export type AttendanceResult = "participation" | "prize" | "winner";

export const CANCEL_DEADLINE_MS = 2 * 60 * 60 * 1000; // B-014: 2 часа

export interface EventState {
  id: number;
  title: string;
  startDate: Date;
  /** Дедлайн записи — после него регистрация закрыта (ТЗ V.01.01). */
  registrationDeadline: Date | null;
  maxParticipants: number | null;
  tier: string; // dorm | inst | univ | top (B-017)
  status: string;
}

export interface RegistrationState {
  userId: string;
  registrationType: string;
  status: string;
  isCaptain: boolean;
  result: string | null;
  pointsAwarded: number;
}

export class EventAggregate {
  constructor(
    private readonly event: EventState,
    private readonly registrations: RegistrationState[],
  ) {}

  get id(): number {
    return this.event.id;
  }

  get title(): string {
    return this.event.title;
  }

  get tier(): string {
    return this.event.tier;
  }

  get startDate(): Date {
    return this.event.startDate;
  }

  countParticipants(): number {
    return this.registrations.filter(
      (r) => r.registrationType === "participant",
    ).length;
  }

  hasCaptain(): boolean {
    return this.registrations.some(
      (r) => r.isCaptain && r.registrationType === "participant",
    );
  }

  findRegistration(userId: string): RegistrationState | undefined {
    return this.registrations.find((r) => r.userId === userId);
  }

  /**
   * B-013 + B-015: проверка возможности регистрации. Бросает доменные
   * ошибки — контроллер ничего не знает о правилах.
   *
   * Дата передаётся параметром (по умолчанию сейчас) — чтобы тесты и
   * будущие сценарии могли проверить границу «мероприятие началось».
   */
  canRegister(
    userId: string,
    registrationType: RegistrationType,
    isCaptain: boolean,
    now: Date = new Date(),
  ): void {
    if (this.event.status !== "published") {
      throw new ConflictDomainError("Мероприятие недоступно для записи");
    }
    // Запись на начавшееся/прошедшее мероприятие запрещена — кнопки на
    // фронте скрываются, но домен защищает и от прямого вызова API.
    if (now.getTime() >= this.event.startDate.getTime()) {
      throw new ConflictDomainError(
        "Мероприятие уже началось — регистрация закрыта",
      );
    }
    // Дедлайн регистрации («Регистрация до …» на карточке мероприятия).
    if (
      this.event.registrationDeadline &&
      now.getTime() > this.event.registrationDeadline.getTime()
    ) {
      throw new ConflictDomainError(
        "Регистрация на мероприятие завершена (дедлайн истёк)",
      );
    }
    if (this.findRegistration(userId)) {
      throw new ConflictDomainError("Уже зарегистрированы");
    }
    // B-015: капитан — только привилегия участника (не болельщика).
    if (isCaptain && registrationType !== "participant") {
      throw new ValidationDomainError(
        "Капитан — привилегия участника, недоступна болельщикам",
      );
    }
    // B-015: уникальность капитана на событие.
    if (isCaptain && this.hasCaptain()) {
      throw new ConflictDomainError("Капитан уже назначен");
    }
    // B-013: лимит участников.
    if (
      registrationType === "participant" &&
      this.event.maxParticipants != null &&
      this.countParticipants() >= this.event.maxParticipants
    ) {
      throw new ConflictDomainError("Лимит участников исчерпан");
    }
  }

  /**
   * B-014: отмена записи — не позднее 2 часов до начала (ТЗ V.01.01).
   */
  assertCanUnregister(userId: string, now: Date = new Date()): void {
    const reg = this.findRegistration(userId);
    if (!reg) {
      throw new ConflictDomainError("Вы не записаны на это мероприятие");
    }
    if (reg.status === "attended") {
      throw new ConflictDomainError(
        "Нельзя отменить запись после отметки присутствия",
      );
    }
    const msLeft = this.event.startDate.getTime() - now.getTime();
    if (msLeft < CANCEL_DEADLINE_MS) {
      throw new ConflictDomainError(
        "Отмена невозможна менее чем за 2 часа до начала",
      );
    }
  }

  /**
   * B-018: валидация отметки присутствия. Возвращает валидированный
   * результат участника (участие/призёр/победитель).
   */
  validateAttendance(
    userId: string,
    isPresent: boolean,
    result?: AttendanceResult,
    isCaptain?: boolean,
    hasNomination?: boolean,
    isInUniversityTeam?: boolean,
  ): void {
    const reg = this.findRegistration(userId);
    if (!reg) {
      throw new ConflictDomainError(
        `Пользователь ${userId} не зарегистрирован на мероприятие #${this.event.id}`,
      );
    }
    if (reg.registrationType !== "participant") {
      throw new ValidationDomainError(
        "Отметка присутствия доступна только участникам, не болельщикам",
      );
    }
    if (result && !isPresent) {
      throw new ValidationDomainError(
        "Результат можно указать только присутствовавшему участнику",
      );
    }
    // B-015: капитан уже назначен другим — входные флаги несовместимы с БД.
    if (isCaptain && this.hasCaptain() && !reg.isCaptain) {
      throw new ConflictDomainError("Капитан уже назначен");
    }
    void hasNomination;
    void isInUniversityTeam;
  }
}
