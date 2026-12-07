import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import * as bcrypt from "bcrypt";
import { Inject } from "@nestjs/common";
import {
  USERS_REPOSITORY,
  type UsersRepositoryPort,
} from "../../application/ports/repository-tokens";
import { TokenPairService } from "../../application/use-cases/auth/token-pair.service";
import type { UserSnapshot } from "../../domain/user/user.aggregate";

/**
 * AuthQueryService — тестовый вход (email/password) и маппинг в HTTP-ответ.
 *
 * TPU-логин и refresh вынесены в use cases (B-027): LoginViaTpuUseCase
 * (через anti-corruption layer, B-029) и RefreshTokenUseCase.
 */
@Injectable()
export class AuthQueryService {
  constructor(
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepositoryPort,
    private readonly tokenPair: TokenPairService,
  ) {}

  async testLogin(
    email: string,
    password: string,
  ): Promise<{
    user: UserSnapshot;
    accessToken: string;
    refreshToken: string;
  }> {
    const user = await this.users.findByEmail(email);
    if (!user) throw new NotFoundException("Пользователь не найден");

    // passwordHash не входит в доменный снапшот — берём отдельно (порт).
    const hash = await this.users.getPasswordHash(user.id);
    if (!hash) {
      throw new UnauthorizedException(
        "Этот аккаунт создан через TPU SSO — войдите через ТПУ",
      );
    }
    const isPasswordValid = await bcrypt.compare(password, hash);
    if (!isPasswordValid) throw new UnauthorizedException("Неверный пароль");

    const tokens = await this.tokenPair.signPair({
      id: user.id,
      email: user.email,
      role: user.role,
    });
    return { user, ...tokens };
  }
}
