/**
 * TpuSsoPort — порт SSO-провайдера ТПУ (B-029, anti-corruption layer).
 *
 * Use case (LoginViaTpuUseCase) работает ТОЛЬКО с этим интерфейсом и
 * SsoUser — он не знает ни endpoint'ов ТПУ, ни формата их ответов.
 * Если ТПУ сменит протокол — меняется только TpuSsoAdapter.
 */
export interface SsoUser {
  /** ID из SSO ТПУ (какой формат приходит — таким и храним). */
  tpuId: string | null;
  email: string | null;
  firstName: string;
  lastName: string;
  middleName: string | null;
  group: string | null;
  faculty: string | null;
}

export interface TpuSsoPort {
  /**
   * Обмен authorization code на профиль пользователя.
   * Бросает UnauthorizedDomainError-совместимые ошибки при неудаче.
   */
  getUserByCode(
    code: string,
    codeVerifier: string,
    state?: string,
  ): Promise<SsoUser>;
}

export const TPU_SSO_PORT = "TPU_SSO_PORT";
