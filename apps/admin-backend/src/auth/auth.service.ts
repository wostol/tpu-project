import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { ConfigService } from '@nestjs/config'
import * as bcrypt from 'bcrypt'
import { PrismaService } from '../prisma/prisma.service'
import type { AuthUser, UserRole } from '../common/interfaces/auth-user.interface'

/**
 * AuthService — бизнес-логика аутентификации для admin-backend.
 *
 * Использует ту же модель User и те же JWT-секреты, что и apps/backend —
 * токены взаимозаменяемы между двумя бэкендами.
 *
 * Дополнительно: при логине проверяет, что user.role === 'ADMIN'.
 * Обычный USER не может войти в админку.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async testLogin(
    email: string,
    password: string,
  ): Promise<{ user: AuthUser; accessToken: string; refreshToken: string }> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    })

    if (!user) {
      throw new NotFoundException('Пользователь не найден')
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash)
    if (!isPasswordValid) {
      throw new UnauthorizedException('Неверный пароль')
    }

    if (user.role !== 'ADMIN') {
      throw new UnauthorizedException('Доступ только для администраторов')
    }

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      role: user.role as UserRole,
    }

    const accessToken = await this.generateAccessToken(authUser)
    const refreshToken = await this.generateRefreshToken(authUser)

    this.logger.log(`✓ Admin login: ${user.email}`)
    return { user: authUser, accessToken, refreshToken }
  }

  async refresh(
    refreshToken: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    try {
      const payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.configService.get<string>('jwt.refreshSecret'),
      })

      // Проверяем, что пользователь всё ещё админ
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
      })
      if (!user || user.role !== 'ADMIN') {
        throw new UnauthorizedException('Доступ только для администраторов')
      }

      const authUser: AuthUser = {
        id: user.id,
        email: user.email,
        role: user.role as UserRole,
      }

      return {
        accessToken: await this.generateAccessToken(authUser),
        refreshToken: await this.generateRefreshToken(authUser),
      }
    } catch {
      throw new UnauthorizedException('Невалидный refresh-токен')
    }
  }

  private async generateAccessToken(user: AuthUser): Promise<string> {
    return this.jwtService.signAsync(
      { sub: user.id, email: user.email, role: user.role },
      {
        secret: this.configService.get<string>('jwt.accessSecret'),
        expiresIn: this.configService.get<string>('jwt.accessTtl') as any,
      },
    )
  }

  private async generateRefreshToken(user: AuthUser): Promise<string> {
    return this.jwtService.signAsync(
      { sub: user.id, email: user.email, role: user.role, type: 'refresh' },
      {
        secret: this.configService.get<string>('jwt.refreshSecret'),
        expiresIn: this.configService.get<string>('jwt.refreshTtl') as any,
      },
    )
  }
}
