import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  USERS_REPOSITORY,
  type UsersRepositoryPort,
} from "../../ports/repository-tokens";
import {
  TPU_SSO_PORT,
  type SsoUser,
  type TpuSsoPort,
} from "../../ports/sso.port";
import { TokenPairService } from "./token-pair.service";
import { Err, Ok, type Result } from "../../../shared/result";
import { ValidationDomainError } from "../../../domain/shared/domain-error";
import type { UserSnapshot } from "../../../domain/user/user.aggregate";

/**
 * LoginViaTpuUseCase — вход через SSO ТПУ (B-011 + B-029).
 *
 * Anti-corruption layer (B-029): use case знает только TpuSsoPort и
 * доменный SsoUser. Детали протокола ТПУ (endpoint'ы, форматы ответов)
 * инкапсулированы в TpuSsoAdapter (infrastructure/sso).
 *
 * Сопоставление пользователя: по tpuId, затем по email; если не найден —
 * создаётся (OAuth-only, passwordHash='', role=USER или ADMIN из
 * ADMIN_EMAILS). Баллы и роль существующих НЕ затираются.
 *
 * Возвращает Result (B-028) — явные ошибки вместо исключений.
 */
@Injectable()
export class LoginViaTpuUseCase {
  constructor(
    @Inject(TPU_SSO_PORT) private readonly sso: TpuSsoPort,
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepositoryPort,
    private readonly tokenPair: TokenPairService,
    private readonly config: ConfigService,
  ) {}

  async execute(
    code: string,
    codeVerifier: string,
    state?: string,
  ): Promise<
    Result<
      { user: UserSnapshot; accessToken: string; refreshToken: string },
      ValidationDomainError
    >
  > {
    // Anti-corruption layer: наружу — доменный SsoUser.
    const ssoUser: SsoUser = await this.sso.getUserByCode(
      code,
      codeVerifier,
      state,
    );

    if (!ssoUser.tpuId && !ssoUser.email) {
      return Err(
        new ValidationDomainError(
          "TPU OAuth: профиль не содержит ни id, ни email — невозможно создать пользователя",
        ),
      );
    }

    // Find-or-create по tpuId, затем по email.
    let user: UserSnapshot | null = null;
    if (ssoUser.tpuId) {
      user = await this.users.findByTpuId(ssoUser.tpuId);
    }
    if (!user && ssoUser.email) {
      user = await this.users.findByEmail(ssoUser.email.toLowerCase());
    }

    if (user) {
      user = await this.users.updateFromSso(user.id, {
        ...(ssoUser.tpuId && { tpuId: ssoUser.tpuId }),
        ...(ssoUser.email && { email: ssoUser.email.toLowerCase() }),
        ...(ssoUser.firstName && { firstName: ssoUser.firstName }),
        ...(ssoUser.lastName && { lastName: ssoUser.lastName }),
        ...(ssoUser.middleName != null && { middleName: ssoUser.middleName }),
        ...(ssoUser.group != null && { group: ssoUser.group }),
        ...(ssoUser.faculty != null && { faculty: ssoUser.faculty }),
      });
    } else {
      const email = ssoUser.email
        ? ssoUser.email.toLowerCase()
        : `tpu_${ssoUser.tpuId}@tpu.ru`;
      const adminEmails = this.config.get<string[]>("adminEmails") ?? [];
      const role = adminEmails.includes(email) ? "ADMIN" : "USER";
      user = await this.users.createFromSso({
        email,
        passwordHash: "",
        firstName: ssoUser.firstName || "Студент",
        lastName: ssoUser.lastName || "ТПУ",
        middleName: ssoUser.middleName,
        tpuId: ssoUser.tpuId ?? undefined,
        group: ssoUser.group ?? undefined,
        faculty: ssoUser.faculty ?? undefined,
        role,
      });
    }

    if (!user) {
      return Err(
        new ValidationDomainError(
          "TPU OAuth: не удалось сохранить пользователя",
        ),
      );
    }

    const tokens = await this.tokenPair.signPair({
      id: user.id,
      email: user.email,
      role: user.role,
    });

    return Ok({ user, ...tokens });
  }
}
