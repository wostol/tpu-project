import {
  Body,
  Controller,
  Post,
  Res,
  HttpCode,
  HttpStatus,
} from "@nestjs/common";
import { Response } from "express";
import { ConfigService } from "@nestjs/config";
import { ApiTags, ApiOperation, ApiResponse } from "@nestjs/swagger";
import { AuthService } from "./auth.service";
import { TestLoginDto } from "./dto/test-login.dto";
import { TpuLoginDto } from "./dto/tpu-login.dto";
import { Public } from "../common/decorators/public.decorator";

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  @Post("test-login")
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Тестовый вход (без TPU OAuth)" })
  async testLogin(
    @Body() dto: TestLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: unknown }> {
    const result = await this.authService.testLogin(dto.email, dto.password);
    this.setAuthCookies(res, result.accessToken, result.refreshToken);
    return { user: result.user };
  }

  /**
   * B-011: TPU SSO OAuth 2.0 вход.
   * Body: { code, codeVerifier, state? }
   * state обязателен по доке ТПУ для обмена token — передаём если есть.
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
  @ApiResponse({ status: 501, description: "OAuth не настроен" })
  async tpuLogin(
    @Body() dto: TpuLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ user: unknown }> {
    const result = await this.authService.tpuLogin(
      dto.code,
      dto.codeVerifier,
      dto.state,
    );
    this.setAuthCookies(res, result.accessToken, result.refreshToken);
    return { user: result.user };
  }

  @Post("logout")
  @Public()
  @HttpCode(HttpStatus.OK)
  async logout(
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    this.clearAuthCookies(res);
    return { ok: true };
  }

  @Post("refresh")
  @Public()
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ ok: true }> {
    const refreshToken = res.req.cookies?.refresh_token;
    if (!refreshToken) return { ok: true };
    try {
      const result = await this.authService.refresh(refreshToken);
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
