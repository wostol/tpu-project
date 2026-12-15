/**
 * AuthUser — данные о пользователе, извлечённые из JWT.
 * Это то, что возвращается из JwtStrategy.validate() и кладётся в request.user.
 */
export interface AuthUser {
  id: number
  email: string
  role: 'USER' | 'ADMIN'
  firstName?: string
  lastName?: string
  middleName?: string
}

export type UserRole = 'USER' | 'ADMIN'
