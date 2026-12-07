/**
 * JwtStrategy — извлекает JWT из cookie `access_token` (или Authorization
 * header), проверяет подпись и возвращает AuthUser в request.user.
 *
 * B-012: sub — UUID (строка).
 *
 * I-001 (Фаза 3): после проверки подписи сверяемся с blacklist
 * (logout отзывает токен до истечения). Без Redis blacklist живёт
 * в памяти процесса — контракт тот же.
 */
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ConfigService } from "@nestjs/config";
import { ExtractJwt, Strategy } from "passport-jwt";
import type { Request } from "express";
import type { AuthUser } from "../../../common/interfaces/auth-user.interface";
import type { JwtPayload } from "./jwt-payload.interface";
import { TokenBlacklistService } from "../../../infrastructure/cache/token-blacklist.service";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, "jwt") {
  constructor(
    configService: ConfigService,
    private readonly tokenBlacklist: TokenBlacklistService,
  ) {
    const secret = configService.get<string>("jwt.accessSecret");
    if (!secret) {
      throw new Error("JWT_ACCESS_SECRET не задан в .env");
    }

    super({
      // JWT ищется сначала в cookie, потом в Authorization: Bearer ...
      jwtFromRequest: ExtractJwt.fromExtractors([
        (request) => request?.cookies?.access_token ?? null,
        ExtractJwt.fromAuthHeaderAsBearerToken(),
      ]),
      ignoreExpiration: false,
      secretOrKey: secret,
      // I-001: нужен request, чтобы достать сырой токен для blacklist.
      passReqToCallback: true,
    });
  }

  /**
   * validate() вызывается после проверки подписи JWT.
   * Возвращает то, что попадёт в request.user.
   */
  async validate(req: Request, payload: JwtPayload): Promise<AuthUser> {
    if (!payload.sub || !payload.email || !payload.role) {
      throw new UnauthorizedException("Некорректный токен");
    }

    // I-001: токен отозван через logout?
    const rawToken: string | undefined =
      (req?.cookies?.access_token as string | undefined) ??
      req?.headers?.authorization?.replace(/^Bearer\s+/i, "");
    if (rawToken && (await this.tokenBlacklist.isRevoked(rawToken))) {
      throw new UnauthorizedException("Сессия завершена (logout)");
    }

    return {
      id: payload.sub,
      email: payload.email,
      role: payload.role as AuthUser["role"],
    };
  }
}
