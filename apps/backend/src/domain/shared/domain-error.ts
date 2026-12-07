/**
 * DomainError — иерархия доменных ошибок (B-028).
 *
 * Домен не знает про HTTP. Вместо NotFoundException/BadRequestException
 * из @nestjs/common домен бросает СВОИ ошибки с кодом. На границе с HTTP
 * HttpExceptionFilter маппит их в HTTP-коды (один фильтр — одно место
 * маппинга, как требует B-028).
 */

/** Код доменной ошибки — по нему фильтр выбирает HTTP-статус. */
export type DomainErrorCode =
  | "NOT_FOUND"
  | "CONFLICT"
  | "VALIDATION"
  | "INVALID_TRANSITION"
  | "UNAUTHORIZED";

export class DomainError extends Error {
  /** Код заполняется подклассами ('NOT_FOUND' и т.д.). */
  readonly code!: DomainErrorCode;
}

/** Сущность не найдена → HTTP 404. */
export class NotFoundDomainError extends DomainError {
  readonly code = "NOT_FOUND" as const;
}

/** Конфликт бизнес-правил (дубликат, лимит) → HTTP 409. */
export class ConflictDomainError extends DomainError {
  readonly code = "CONFLICT" as const;
}

/** Нарушение инварианта/валидации домена → HTTP 400. */
export class ValidationDomainError extends DomainError {
  readonly code = "VALIDATION" as const;
}

/** Запрещённый переход state machine заказа (B-020) → HTTP 409. */
export class InvalidTransitionDomainError extends DomainError {
  readonly code = "INVALID_TRANSITION" as const;
}
