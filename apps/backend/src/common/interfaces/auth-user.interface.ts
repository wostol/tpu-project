/**
 * AuthUser — данные о пользователе, извлечённые из JWT.
 * Это то, что возвращается из JwtStrategy.validate() и вкладывается в request.user.
 *
 * B-012: id — UUID (строка), не число.
 */
export interface AuthUser {
  id: string;
  email: string;
  role: "USER" | "ADMIN" | "PF";
}

/**
 * UserRole — типобезопасный enum для ролей.
 * B-022: добавлена роль PF — преподаватель физического воспитания
 * (доступ к экспорту бонусов физ-ры).
 */
export type UserRole = "USER" | "ADMIN" | "PF";
