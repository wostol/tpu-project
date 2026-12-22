import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common'
import { JwtService } from '@nestjs/jwt'
import { ConfigService } from '@nestjs/config'
import * as bcrypt from 'bcrypt'
import { PrismaService } from '../prisma/prisma.service'
import type { AuthUser, UserRole } from '../common/interfaces/auth-user.interface'
import type { IAppConfig } from '../config/configuration'
import { TpuOauthService } from './tpu-oauth.service'
import { AdminEmailsService } from '../admin-emails/admin-emails.service'

/**
 * AuthService — бизнес-логика аутентификации admin-backend.
 *
 * Два способа входа:
 *   1. testLogin(email, password) — для dev/теста, без TPU OAuth.
 *      Допускает только пользователей с role=ADMIN.
 *   2. tpuLogin(code, codeVerifier) — продакшн-вход через TPU OAuth.
 *      Обменивает code на access_token, тащит профиль, проверяет email
 *      по ADMIN_EMAILS или по whitelist (AdminEmail) или по уже выданной
 *      role=ADMIN в БД. Если условие выполнено — ставит role=ADMIN и пускает.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name)

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly tpuOauth: TpuOauthService,
    private readonly adminEmailsService: AdminEmailsService,
  ) {}

  // ─── Способ 1: test-login (dev) ──────────────────────────────────────────

  async testLogin(
    email: string,
    password: string,
  ): Promise<{ user: AuthUser; accessToken: string; refreshToken: string }> {
    const user = await this.prisma.user.findUnique({
      include: { role: true },
      where: { email: email.toLowerCase() },
    })

    if (!user) {
      throw new NotFoundException('Пользователь не найден')
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash)
    if (!isPasswordValid) {
      throw new UnauthorizedException('Неверный пароль')
    }

    if (user.role.code !== 'ADMIN') {
      throw new ForbiddenException('Доступ только для администраторов')
    }

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      role: user.role.code as UserRole,
      firstName: user.firstName,
      lastName: user.lastName,
      middleName: user.middleName ?? undefined,
    }

    const accessToken = await this.generateAccessToken(authUser)
    const refreshToken = await this.generateRefreshToken(authUser)

    this.logger.log(`✓ Test login: ${user.email} (${user.role.code})`)
    return { user: authUser, accessToken, refreshToken }
  }

  // ─── Способ 2: TPU OAuth login (prod) ────────────────────────────────────

  /**
   * Вход через TPU OAuth (code flow с PKCE).
   *
   * Flow:
   *   1. Проверяем, что TPU OAuth сконфигурирован (env vars заполнены).
   *   2. Обмениваем code + codeVerifier на TPU access_token.
   *   3. Таcщим профиль пользователя + study info из TPU API.
   *   4. Проверяем, что email подходит под одно из условий:
   *        a) есть в ADMIN_EMAILS (env, бутстрап/fallback);
   *        b) есть в whitelist (таблица AdminEmail, управляется из UI);
   *        c) пользователь уже имеет role=ADMIN в БД.
   *      Если ни одно не выполнено — 403 Forbidden.
   *   5. Создаём или обновляем User в БД (role=ADMIN).
   *   6. Выпускаем наши JWT access + refresh.
   */
  async tpuLogin(
    code: string,
    codeVerifier: string,
    clientOrigin?: string,
  ): Promise<{ user: AuthUser; accessToken: string; refreshToken: string }> {
    if (!this.tpuOauth.isConfigured()) {
      throw new ServiceUnavailableException(
        'TPU OAuth не сконфигурирован. Заполните TPU_CLIENT_ID, TPU_CLIENT_SECRET, TPU_API_KEY в .env. ' +
          'Для dev-теста используйте /api/auth/test-login.',
      )
    }

    const tpu = this.configService.get<IAppConfig['tpu']>('tpu')!
    // redirect_uri ДОЛЖЕН совпадать с тем, что использовалось при authorize.
    // Фронтенд использует window.location.origin (без пути) — значит и здесь
    // берём только origin из заголовка, без /auth/callback.
    const redirectUri = clientOrigin || tpu.redirectUri

    // Шаг 1-2: обмен code → access_token
    const tokenResp = await this.tpuOauth.exchangeCodeForToken(
      code,
      codeVerifier,
      redirectUri,
    )

    // Шаг 3: получить профиль
    const rawUser = await this.tpuOauth.getUserInfo(
      tokenResp.access_token,
      tokenResp.token_type,
    )

    const transformed = this.tpuOauth.transformTpuUser(rawUser)
    // transformTpuUser уже приводит email к нижнему регистру;
    // добавляем .trim() на всякий случай.
    transformed.email = transformed.email.trim()

    // Шаг 4: проверить, что email подходит под одно из условий админа.
    const adminEmails = this.configService.get<string[]>('adminEmails') ?? []
    const isWhitelisted =
      await this.adminEmailsService.isWhitelisted(transformed.email)
    const existingUser = await this.prisma.user.findUnique({
      include: { role: true },
      where: { email: transformed.email },
    })

    const isAdmin =
      adminEmails.includes(transformed.email) ||
      isWhitelisted ||
      existingUser?.role.code === 'ADMIN'

    if (!isAdmin) {
      this.logger.warn(
        `✗ TPU login rejected: ${transformed.email} не в ADMIN_EMAILS, не в whitelist и не ADMIN в БД`,
      )
      throw new ForbiddenException(
        'Доступ только для администраторов. Ваш email не в списке ADMIN_EMAILS и не в whitelist админов.',
      )
    }

    // Шаг 5: create-or-update User в БД (повышаем до ADMIN)
    const user = await this.upsertUser(transformed, 'ADMIN')

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      role: user.role.code as UserRole,
      firstName: user.firstName,
      lastName: user.lastName,
      middleName: user.middleName ?? undefined,
    }

    const accessToken = await this.generateAccessToken(authUser)
    const refreshToken = await this.generateRefreshToken(authUser)

    this.logger.log(`✓ TPU OAuth login: ${user.email} (ADMIN)`)
    return { user: authUser, accessToken, refreshToken }
  }

  // ─── Refresh ─────────────────────────────────────────────────────────────

  async refresh(
    refreshToken: string,
  ): Promise<{ user: AuthUser; accessToken: string; refreshToken: string }> {
    try {
      const payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.configService.get<string>('jwt.refreshSecret'),
      })

      // Проверяем, что пользователь всё ещё админ
      const user = await this.prisma.user.findUnique({
      include: { role: true },
        where: { id: payload.sub },
      })
      if (!user || user.role.code !== 'ADMIN') {
        throw new ForbiddenException('Доступ только для администраторов')
      }

      const authUser: AuthUser = {
        id: user.id,
        email: user.email,
        role: user.role.code as UserRole,
        firstName: user.firstName,
        lastName: user.lastName,
        middleName: user.middleName ?? undefined,
      }

      return {
        user: authUser,
        accessToken: await this.generateAccessToken(authUser),
        refreshToken: await this.generateRefreshToken(authUser),
      }
    } catch {
      throw new UnauthorizedException('Невалидный refresh-токен')
    }
  }

  // ─── Private helpers ─────────────────────────────────────────────────────

  /**
   * Создаёт или обновляет User в БД по email.
   * Пароль не нужен при TPU OAuth (пользователь вошёл через TPU),
   * но поле passwordHash NOT NULL в схеме — ставим случайный bcrypt-хеш.
   */
  private async upsertUser(
    data: {
      email: string
      username?: string
      firstName: string
      lastName: string
      middleName?: string
      tpuId?: string
      faculty?: string
      group?: string
    },
    role: 'USER' | 'ADMIN',
  ) {
    const existing = await this.prisma.user.findUnique({
      include: { role: true },
      where: { email: data.email },
    })

    if (existing) {
      // Обновляем профиль, сохраняем роль (возможно повышаем до ADMIN)
      return this.prisma.user.update({
      include: { role: true },
        where: { email: data.email },
        data: {
          firstName: data.firstName,
          lastName: data.lastName,
          middleName: data.middleName,
          username: data.username ?? existing.username ?? null,
          tpuId: data.tpuId ? data.tpuId : existing.tpuId,
          faculty: data.faculty ?? existing.faculty ?? null,
          group: data.group ?? existing.group ?? null,
          role: { connect: { code: role } },
        },
      })
    }

    // Создаём нового — passwordHash не нужен для OAuth-пользователя,
    // но схема требует NOT NULL. Ставим случайный хеш (войти по паролю не выйдет).
    const randomPasswordHash = await bcrypt.hash(
      Math.random().toString(36).slice(2) + Date.now().toString(36),
      10,
    )

    return this.prisma.user.create({
      include: { role: true },
      data: {
        email: data.email,
        passwordHash: randomPasswordHash,
        firstName: data.firstName,
        lastName: data.lastName,
        middleName: data.middleName,
        username: data.username,
        tpuId: data.tpuId ? data.tpuId : undefined,
        faculty: data.faculty,
        group: data.group,
        role: { connect: { code: role } },
      },
    })
  }

  private async generateAccessToken(user: AuthUser): Promise<string> {
    return this.jwtService.signAsync(
      { sub: user.id, email: user.email, role: user.role, firstName: user.firstName, lastName: user.lastName, middleName: user.middleName },
      {
        secret: this.configService.get<string>('jwt.accessSecret'),
        expiresIn: this.configService.get<string>('jwt.accessTtl') as any,
      },
    )
  }

  private async generateRefreshToken(user: AuthUser): Promise<string> {
    return this.jwtService.signAsync(
      { sub: user.id, email: user.email, role: user.role, firstName: user.firstName, lastName: user.lastName, middleName: user.middleName, type: 'refresh' },
      {
        secret: this.configService.get<string>('jwt.refreshSecret'),
        expiresIn: this.configService.get<string>('jwt.refreshTtl') as any,
      },
    )
  }
}
