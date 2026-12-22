import type { DomainError } from "../domain/shared/domain-error";

/**
 * Result<T, E> — результат операции без исключений (B-028).
 *
 * Проблема: контроллер «знает» HTTP-коды (NotFoundException,
 * BadRequestException) — доменный слой протекает в HTTP. Тип Promise<Order>
 * не говорит, что может пойти не так.
 *
 * На границе с HTTP HttpExceptionFilter маппит DomainError в HTTP-коды.
 * Use cases, где важна явность ошибок (LoginViaTpuUseCase), возвращают
 * Result. Пошагово можно перевести остальные use cases на Result,
 * не ломая контроллеры (дорожная карта: «можно отложить на потом»).
 */

export type Result<T, E = DomainError> =
  { ok: true; value: T } | { ok: false; error: E };

export const Ok = <T>(value: T): Result<T, never> => ({ ok: true, value });

export const Err = <E>(error: E): Result<never, E> => ({ ok: false, error });

/** Утилита: вызвать fn, перехватив DomainError в Err (для постепенной миграции). */
export async function attempt<T>(
  fn: () => Promise<T>,
): Promise<Result<T, DomainError>> {
  try {
    return Ok(await fn());
  } catch (e) {
    if (e instanceof Error && "code" in e) {
      return Err(e as DomainError);
    }
    throw e;
  }
}
