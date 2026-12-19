import { Injectable, UnauthorizedException } from "@nestjs/common";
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
 *
 * Аудит (§6, перечисление email): все исходы входа теперь отвечают
 * ОДИНАКОВО — 401 «Неверный email или пароль». Раньше «Пользователь не
 * найден» (404) отличался от «Неверный пароль» (401) — это позволяло
 * перебором выяснять, какие адреса зарегистрированы. Единый ответ
 * закрывает перечисление; реальные причины — в логах сервера.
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
    const GENERIC_MSG = "Неверный email или пароль";

    const user = await this.users.findByEmail(email);
    if (!user) throw new UnauthorizedException(GENERIC_MSG);

    // passwordHash не входит в доменный снапшот — берём отдельно (порт).
    const hash = await this.users.getPasswordHash(user.id);
    if (!hash) {
      // Аккаунт без пароля (вход через TPU SSO) — наружу то же сообщение:
      // факт существования email не должен подтверждаться ответом.
      throw new UnauthorizedException(GENERIC_MSG);
    }
    const isPasswordValid = await bcrypt.compare(password, hash);
    if (!isPasswordValid) throw new UnauthorizedException(GENERIC_MSG);

    const tokens = await this.tokenPair.signPair({
      id: user.id,
      email: user.email,
      role: user.role,
    });
    return { user, ...tokens };
  }
}
