import { Injectable } from "@nestjs/common";
import { TokenPairService } from "./token-pair.service";

/**
 * RefreshTokenUseCase — обновление пары токенов по refresh-токену (B-027).
 *
 * Контроллер принимает DTO, вызывает use case, маппит результат в HTTP.
 * Бизнес-логика ротации токенов больше не вшита в HTTP-слой.
 */
@Injectable()
export class RefreshTokenUseCase {
  constructor(private readonly tokenPairService: TokenPairService) {}

  async execute(refreshToken: string): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    const payload =
      await this.tokenPairService.verifyRefreshToken(refreshToken);
    // Ротация: выпускаем новую пару (старый refresh инвалидируется сроком).
    return this.tokenPairService.signPair({
      id: payload.id,
      email: payload.email,
      role: payload.role,
    });
  }
}
