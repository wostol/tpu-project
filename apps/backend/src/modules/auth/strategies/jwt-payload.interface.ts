/**
 * JwtPayload — полезная нагрузка access/refresh токена.
 */
export interface JwtPayload {
  /** UUID пользователя (B-012). */
  sub: string;
  email: string;
  role: string;
  /** Только для refresh-токенов. */
  type?: "refresh";
  iat?: number;
  exp?: number;
}
