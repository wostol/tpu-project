import { createParamDecorator, ExecutionContext } from '@nestjs/common'
import type { AuthUser } from '../interfaces/auth-user.interface'

/**
 * @CurrentUser() — достаёт пользователя из request.user.
 *
 * @example
 *   @Get('me')
 *   getMe(@CurrentUser() user: AuthUser) { return user }
 */
export const CurrentUser = createParamDecorator(
  (data: keyof AuthUser | undefined, ctx: ExecutionContext): AuthUser | AuthUser[keyof AuthUser] | undefined => {
    const request = ctx.switchToHttp().getRequest()
    const user = request.user as AuthUser | undefined
    return data ? user?.[data] : user
  },
)
