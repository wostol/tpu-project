import {
  Body,
  Controller,
  Post,
  Res,
  HttpCode,
  HttpStatus,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { Response } from "express";
import { ConfigService } from "@nestjs/config";
import { ApiTags, ApiOperation, ApiResponse } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import { AuthQueryService } from "./auth-query.service";
import { LoginViaTpuUseCase } from "../../application/use-cases/auth/login-via-tpu.use-case";
import { RefreshTokenUseCase } from "../../application/use-cases/auth/refresh-token.use-case";
import { TestLoginDto } from "./dto/test-login.dto";
import { TpuLoginDto } from "./dto/tpu-login.dto";
import { Public } from "../../common/decorators/public.decorator";
import { LastActivityService } from "../../infrastructure/security/last-activity.service";
import { AuthUser } from "../../common/interfaces/auth-user.interface";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { TokenBlacklistService } from "../../infrastructure/cache/token-blacklist.service";

/**
 * AuthController — HTTP-слой аутентификации (B-027: тонкий контроллер).
 *
 *   POST /api/auth/test-login  — тестовый вход
 *   POST /api/auth/login       — TPU SSO OAuth 2.0 (B-011/B-029)
 *   POST /api/auth/logout      — выход (сброс idle-трека, B-030;
 *                                отзыв access-токена через blacklist — I-001)
 *   POST /api/auth/refresh     — ротация токенов (RefreshTokenUseCase)
 */
@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly authQueryService: AuthQueryService,
    private readonly loginViaTpu: LoginViaTpuUseCase,
    private readonly refreshToken: RefreshTokenUseCase,
    private readonly configService: ConfigService,
    private readonly lastActivity: LastActivityService,
    private readonly tokenBlacklist: TokenBlacklistService,
  ) {}

  /**
   * Тестовый вход (email/password) — ТОЛЬКО для разработки.
   *
   * В1 (аудит, высокий дефект): раньше эндпоинт был доступен всегда,
   * включая прод, без отдельного лимита — брутфорс любого аккаунта
   * с хэшем (включая ADMIN/PF) шёл под общим лимитом 100/мин/IP.
   * Теперь:
   *   • гейт AUTH_TEST_LOGIN_ENABLED (по умолчанию ВЫКЛ; в проде не
   *     включать — эндпоинт отвечает 404, как несуществующий);
   *   • жёсткий троттлинг 5 попыток/мин (подбор паролей).
   */
  @Post("test-login")
  @Public()
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({
    summary: "Тестовый вход (только dev: AUTH_TEST_LOGIN_ENABLED)",
  })
  async testLogin(
    @Body() dto: TestLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: unknown }> {
    const enabled =
      this.configService.get<boolean>("auth.testLoginEnabled") ?? false;
    if (!enabled) {
      // Наружу — обычный 404: в проде эндпоинта «не существует».
      throw new NotFoundException();
    }
    const result = await this.authQueryService.testLogin(
      dto.email,
      dto.password,
    );
    this.setAuthCookies(res, result.accessToken, result.refreshToken);
    return {
      user: {
        id: result.user.id,
        email: result.user.email,
        role: result.user.role,
      },
    };
  }

  /**
   * B-011 + B-029: TPU SSO вход через anti-corruption layer.
   * Use case возвращает Result (B-028) — ошибки явные.
   */
  @Post("login")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Вход через TPU SSO OAuth 2.0" })
  @ApiResponse({
    status: 200,
    description: "Успешный вход, cookies установлены",
  })
  @ApiResponse({ status: 401, description: "Ошибка OAuth" })
  async tpuLogin(
    @Body() dto: TpuLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: unknown }> {
    const result = await this.loginViaTpu.execute(
      dto.code,
      dto.codeVerifier,
      dto.state,
    );
    if (!result.ok) {
      throw new UnauthorizedException(result.error.message);
    }
    this.setAuthCookies(
      res,
      result.value.accessToken,
      result.value.refreshToken,
    );
    const { user } = result.value;
    return { user: { id: user.id, email: user.email, role: user.role } };
  }

  @Post("logout")
  @ApiOperation({ summary: "Выход: отзыв access-токена (blacklist, I-001)" })
  @Public()
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentUser() user: AuthUser | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    if (user?.id) this.lastActivity.reset(user.id);

    // I-001 (Фаза 3): отзыв access-токена. Куки уже не вернут токен,
    // но сам JWT без этого живёт до истечения. Blacklist хранит хеш
    // до exp; JwtStrategy его проверяет (см. jwt.strategy.ts).
    const accessToken: string | undefined = res.req?.cookies?.access_token;
    if (accessToken) {
      const exp = this.decodeTokenExp(accessToken);
      await this.tokenBlacklist.revoke(accessToken, exp).catch(() => undefined);
    }

    this.clearAuthCookies(res);
    return { ok: true };
  }

  /** exp из payload JWT (без проверки подписи — она уже пройдена). */
  private decodeTokenExp(token: string): number | undefined {
    try {
      const payload = JSON.parse(
        Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf-8"),
      );
      return typeof payload.exp === "number" ? payload.exp : undefined;
    } catch {
      return undefined;
    }
  }

  @Post("refresh")
  @ApiOperation({ summary: "Ротация пары токенов (RT в httpOnly cookie)" })
  @Public()
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const refreshTokenValue = res.req.cookies?.refresh_token;
    if (!refreshTokenValue) return { ok: true };
    try {
      // B-027: ротация токенов — в use case, контроллер тонкий.
      const result = await this.refreshToken.execute(refreshTokenValue);
      this.setAuthCookies(res, result.accessToken, result.refreshToken);
      return { ok: true };
    } catch {
      this.clearAuthCookies(res);
      return { ok: true };
    }
  }

  private setAuthCookies(
    res: Response,
    accessToken: string,
    refreshToken: string,
  ): void {
    const accessTtl = this.parseTtlToMs(
      this.configService.get<string>("jwt.accessTtl") ?? "15m",
    );
    const refreshTtl = this.parseTtlToMs(
      this.configService.get<string>("jwt.refreshTtl") ?? "7d",
    );
    const baseOptions = {
      httpOnly: true,
      secure: this.configService.get<boolean>("cookie.secure") ?? false,
      sameSite:
        this.configService.get<"lax" | "strict" | "none">("cookie.sameSite") ??
        "lax",
      domain: this.configService.get<string>("cookie.domain") || undefined,
      path: "/",
    };
    res.cookie("access_token", accessToken, {
      ...baseOptions,
      maxAge: accessTtl,
    });
    res.cookie("refresh_token", refreshToken, {
      ...baseOptions,
      maxAge: refreshTtl,
    });
  }

  private clearAuthCookies(res: Response): void {
    const baseOptions = {
      httpOnly: true,
      secure: this.configService.get<boolean>("cookie.secure") ?? false,
      sameSite:
        this.configService.get<"lax" | "strict" | "none">("cookie.sameSite") ??
        "lax",
      domain: this.configService.get<string>("cookie.domain") || undefined,
      path: "/",
    };
    res.clearCookie("access_token", baseOptions);
    res.clearCookie("refresh_token", baseOptions);
  }

  private parseTtlToMs(ttl: string): number {
    const match = /^(\d+)([smhd])$/.exec(ttl);
    if (!match) return 15 * 60 * 1000;
    const value = parseInt(match[1], 10);
    const unit = match[2];
    const multipliers: Record<string, number> = {
      s: 1000,
      m: 60_000,
      h: 3_600_000,
      d: 86_400_000,
    };
    return value * (multipliers[unit] ?? 60_000);
  }
}
