import { Injectable, UnauthorizedException } from '@nestjs/common'
import { PassportStrategy } from '@nestjs/passport'
import { ConfigService } from '@nestjs/config'
import { ExtractJwt, Strategy } from 'passport-jwt'
import type { AuthUser } from '../../common/interfaces/auth-user.interface'

/**
 * JwtStrategy — извлекает JWT из cookie `access_token` или Authorization header,
 * проверяет подпись, возвращает AuthUser в request.user.
 *
 * Секрет тот же, что в apps/backend — токены взаимозаменяемы.
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private configService: ConfigService) {
    const secret = configService.get<string>('jwt.accessSecret')
    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET не задан в .env')
    }

    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        (request: { cookies?: Record<string, string> }) =>
          request?.cookies?.access_token ?? null,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: secret,
    })
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    if (!payload.sub || !payload.email || !payload.role) {
      throw new UnauthorizedException('Некорректный токен')
    }
    return {
      id: payload.sub,
      email: payload.email,
      role: payload.role as AuthUser['role'],
      firstName: payload.firstName,
      lastName: payload.lastName,
      middleName: payload.middleName,
    }
  }
}

interface JwtPayload {
  sub: string
  email: string
  role: string
  firstName?: string
  lastName?: string
  middleName?: string
  iat?: number
  exp?: number
}
