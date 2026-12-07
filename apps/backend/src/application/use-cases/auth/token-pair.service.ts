import { Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";

/**
 * TokenPairService — выпуск пары JWT (access + refresh).
 *
 * Application-сервис: нужен и TestLogin, и TPU-логину, и RefreshTokenUseCase.
 * sub — UUID пользователя (B-012).
 */
@Injectable()
export class TokenPairService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async signPair(user: {
    id: string;
    email: string;
    role: string;
  }): Promise<{ accessToken: string; refreshToken: string }> {
    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        { sub: user.id, email: user.email, role: user.role },
        {
          secret: this.configService.get<string>("jwt.accessSecret"),
          expiresIn: this.configService.get<string>("jwt.accessTtl") as any,
        },
      ),
      this.jwtService.signAsync(
        {
          sub: user.id,
          email: user.email,
          role: user.role,
          type: "refresh",
        },
        {
          secret: this.configService.get<string>("jwt.refreshSecret"),
          expiresIn: this.configService.get<string>("jwt.refreshTtl") as any,
        },
      ),
    ]);
    return { accessToken, refreshToken };
  }

  /**
   * B-027: проверка refresh-токена для RefreshTokenUseCase.
   * Возвращает полезную нагрузку или бросает UnauthorizedException.
   */
  async verifyRefreshToken(token: string): Promise<{
    id: string;
    email: string;
    role: string;
  }> {
    try {
      const payload = await this.jwtService.verifyAsync(token, {
        secret: this.configService.get<string>("jwt.refreshSecret"),
      });
      if (!payload.sub || !payload.email || !payload.role) {
        throw new Error("empty payload");
      }
      return { id: payload.sub, email: payload.email, role: payload.role };
    } catch {
      throw new UnauthorizedException("Невалидный refresh-токен");
    }
  }
}
