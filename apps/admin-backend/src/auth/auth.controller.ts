import { Body, Controller, Get, Post, Res, HttpCode, HttpStatus } from '@nestjs/common'
import { Response } from 'express'
import { ConfigService } from '@nestjs/config'
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger'
import { AuthService } from './auth.service'
import { TestLoginDto } from './dto/test-login.dto'
import { Public } from '../common/decorators/public.decorator'
import { Roles } from '../common/decorators/roles.decorator'
import { CurrentUser } from '../common/decorators/current-user.decorator'
import type { AuthUser } from '../common/interfaces/auth-user.interface'

/**
 * AuthController — /api/auth/* для admin-backend.
 *
 * Endpoints:
 *   POST /test-login  — вход (email + password), только для role=ADMIN
 *   POST /refresh     — обновить access_token
 *   POST /logout      — очистить cookies
 *   GET  /me          — текущий админ (требует JWT + ADMIN)
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post('test-login')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Вход администратора (email + password)' })
  @ApiResponse({ status: 200, description: 'Успешный вход, cookies установлены' })
  @ApiResponse({ status: 401, description: 'Неверный пароль или не админ' })
  @ApiResponse({ status: 404, description: 'Пользователь не найден' })
  async testLogin(
    @Body() dto: TestLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: AuthUser }> {
    const result = await this.authService.testLogin(dto.email, dto.password)
    this.setAuthCookies(res, result.accessToken, result.refreshToken)
    return { user: result.user }
  }

  @Post('refresh')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Обновить access-токен' })
  async refresh(@Res({ passthrough: true }) res: Response): Promise<{ ok: true }> {
    const refreshToken = res.req.cookies?.refresh_token
    if (!refreshToken) {
      return { ok: true }
    }
    try {
      const result = await this.authService.refresh(refreshToken)
      this.setAuthCookies(res, result.accessToken, result.refreshToken)
      return { ok: true }
    } catch {
      this.clearAuthCookies(res)
      return { ok: true }
    }
  }

  @Post('logout')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Выход — очистка cookies' })
  async logout(@Res({ passthrough: true }) res: Response): Promise<{ ok: true }> {
    this.clearAuthCookies(res)
    return { ok: true }
  }

  @Get('me')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Текущий администратор' })
  async me(@CurrentUser() user: AuthUser): Promise<{ user: AuthUser }> {
    return { user }
  }

  // ─── Private helpers ─────────────────────────────────────────────────────

  private setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
    const accessTtl = this.parseTtlToMs(this.configService.get<string>('jwt.accessTtl') ?? '15m')
    const refreshTtl = this.parseTtlToMs(this.configService.get<string>('jwt.refreshTtl') ?? '7d')

    const baseOptions = {
      httpOnly: true,
      secure: this.configService.get<boolean>('cookie.secure') ?? false,
      sameSite: this.configService.get<'lax' | 'strict' | 'none'>('cookie.sameSite') ?? 'lax',
      domain: this.configService.get<string>('cookie.domain') || undefined,
      path: '/',
    }

    res.cookie('access_token', accessToken, { ...baseOptions, maxAge: accessTtl })
    res.cookie('refresh_token', refreshToken, { ...baseOptions, maxAge: refreshTtl })
  }

  private clearAuthCookies(res: Response): void {
    const baseOptions = {
      httpOnly: true,
      secure: this.configService.get<boolean>('cookie.secure') ?? false,
      sameSite: this.configService.get<'lax' | 'strict' | 'none'>('cookie.sameSite') ?? 'lax',
      domain: this.configService.get<string>('cookie.domain') || undefined,
      path: '/',
    }
    res.clearCookie('access_token', baseOptions)
    res.clearCookie('refresh_token', baseOptions)
  }

  private parseTtlToMs(ttl: string): number {
    const match = /^(\d+)([smhd])$/.exec(ttl)
    if (!match) return 15 * 60 * 1000
    const value = parseInt(match[1], 10)
    const unit = match[2]
    const multipliers: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }
    return value * (multipliers[unit] ?? 60_000)
  }
}
