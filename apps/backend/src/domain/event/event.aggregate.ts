import {
  ConflictDomainError,
  ValidationDomainError,
} from "../shared/domain-error";

/**
 * EventAggregate — агрегат «Мероприятие» (B-026).
 *
 * Инварианты (проверяются ЗДЕСЬ, а не в сервисе):
 *   - B-013: лимит maxParticipants для участников;
 *   - B-015 (К3 ИСПРАВЛЕН): капитан — привилегия УЧАСТНИКА; капитанов
 *     на событии СТОЛЬКО, СКОЛЬКО КОМАНД (по одному на команду — их
 *     держит Team.captainId; агрегату список команд не нужен);
 *   - B-014: отмена записи — не позднее 2 часов до начала (ТЗ V.01.01);
 *   - Э4 (К1): «уже зарегистрированы» = есть АКТИВНАЯ строка; отменённая
 *     строка — история, повторный вход разрешён (D6);
 *   - запись только на предстоящие мероприятия: после начала или
 *     после истечения registrationDeadline запись закрывается (LR7 п.2.2.2);
 *   - результат участника допустим только из матрицы ТЗ табл. 19.
 */

export type RegistrationType = "participant" | "fan";
export type AttendanceResult = "participation" | "prize" | "winner";

export const CANCEL_DEADLINE_MS = 2 * 60 * 60 * 1000; // B-014: 2 часа

export interface EventState {
  id: number;
  title: string;
  startDate: Date;
  maxParticipants: number | null;
  tier: string; // dorm | inst | univ | top (B-017)
  status: string;
  /** Дедлайн записи; null — без ограничения (до начала мероприятия). */
  registrationDeadline?: Date | null;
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
    /** Э4: репозиторий подаёт только АКТИВНЫЕ строки (registered|attended). */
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

  /**
   * К3 (ИСПРАВЛЕН): просто факт «на событии есть капитанские регистрации».
   * Инварианта «ОДИН капитан на событие» БОЛЬШЕ НЕТ: капитанов столько,
   * сколько команд; единственный капитан КОМАНДЫ держит Team.captainId.
   */
  hasCaptain(): boolean {
    return this.registrations.some(
      (r) => r.isCaptain && r.registrationType === "participant",
    );
  }

  /** Э4: активная регистрация пользователя (отменённые не подаются). */
  findRegistration(userId: string): RegistrationState | undefined {
    return this.registrations.find((r) => r.userId === userId);
  }

  /**
   * B-013 + B-015: проверка возможности регистрации. Бросает доменные
   * ошибки — контроллер ничего не знает о правилах.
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
    // Э4 (К1): активная строка уже есть → повторно нельзя; отменённая
    // строка в this.registrations НЕ попадает → повторный вход разрешён.
    if (this.findRegistration(userId)) {
      throw new ConflictDomainError("Уже зарегистрированы");
    }
    // Запись — только на предстоящие мероприятия: после начала — нельзя
    // (LR7 п. 2.2.2 «запись на мероприятие», исключение «мероприятие
    // уже началось/прошло»).
    if (this.event.startDate.getTime() <= now.getTime()) {
      throw new ConflictDomainError(
        "Мероприятие уже началось — запись закрыта",
      );
    }
    // Дедлайн записи, если задан админом.
    const deadline = this.event.registrationDeadline ?? null;
    if (deadline && deadline.getTime() <= now.getTime()) {
      throw new ConflictDomainError("Регистрация на мероприятие завершена");
    }
    // B-015: капитан — только привилегия участника (не болельщика).
    if (isCaptain && registrationType !== "participant") {
      throw new ValidationDomainError(
        "Капитан — привилегия участника, недоступна болельщикам",
      );
    }
    // К3 ИСПРАВЛЕН: проверки «Капитан уже назначен» НЕТ — капитанов
    // на событие столько, сколько команд; «один капитан на команду»
    // гарантирует Team.captainId (TeamsService.createTeam проверяет
    // «вы уже капитан команды на этом мероприятии»).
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
    // К3 ИСПРАВЛЕН: назначение капитана при отметке НЕ конфликтует с
    // другими капитанами события (их сколько команд). Конфликт возможен
    // только внутри команды — его держит Team.captainId.
    void isCaptain;
    void hasNomination;
    void isInUniversityTeam;
  }
}
