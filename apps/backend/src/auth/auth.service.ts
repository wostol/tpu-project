import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  NotImplementedException,
  BadRequestException,
  Logger,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { ConfigService } from "@nestjs/config";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../prisma/prisma.service";
import type {
  AuthUser,
  UserRole,
} from "../common/interfaces/auth-user.interface";

/**
 * AuthService — бизнес-логика аутентификации.
 *
 *   - testLogin: проверка email/password
 *   - tpuLogin: TPU SSO OAuth 2.0 flow (code → token → profile → JWT)
 *   - refresh: обновление access-токена по refresh-токену
 */

// TPU OAuth endpoints — по документации https://devdocs.tpu.ru
// Шаг 3: GET https://oauth.tpu.ru/access_token (обмен code на token)
// Шаг 5: GET https://oauth.tpu.ru/user (профиль пользователя)
const TPU_TOKEN_URL = "https://oauth.tpu.ru/access_token";
const TPU_USER_URL = "https://oauth.tpu.ru/user";

// Тип ответа TPU при обмене code → token
interface TpuTokenResponse {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  user_id?: number;
  lichnost_id?: number;
  username?: string;
  error?: string;
  error_description?: string;
  [key: string]: any;
}

// Тип профиля пользователя из TPU /user
interface TpuProfile {
  id?: string | number;
  user_id?: string | number;
  lichnost_id?: string | number;
  email?: string;
  username?: string;
  firstName?: string;
  first_name?: string;
  given_name?: string;
  lastName?: string;
  last_name?: string;
  family_name?: string;
  middleName?: string;
  middle_name?: string;
  group?: string;
  faculty?: string;
  studyInfo?: any;
  [key: string]: any;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  // ─── Test login ────────────────────────────────────────────────────────────

  async testLogin(
    email: string,
    password: string,
  ): Promise<{ user: AuthUser; accessToken: string; refreshToken: string }> {
    const user = await this.prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
    if (!user) throw new NotFoundException("Пользователь не найден");

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) throw new UnauthorizedException("Неверный пароль");

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      role: user.role as UserRole,
    };

    this.logger.log(`✓ Test login: ${user.email} (${user.role})`);
    return {
      user: authUser,
      accessToken: await this.generateAccessToken(authUser),
      refreshToken: await this.generateRefreshToken(authUser),
    };
  }

  // ─── TPU SSO OAuth 2.0 (B-011) ─────────────────────────────────────────────
  //
  // Flow по документации ТПУ (https://devdocs.tpu.ru):
  //   1. Фронт редиректит на https://oauth.tpu.ru/authorize (GET)
  //   2. TPU возвращает code + state на redirect_uri
  //   3. Бэкенд: GET https://oauth.tpu.ru/access_token?client_id=...&code=...
  //      → возвращает access_token, expires_in, refresh_token
  //   4. Бэкенд: GET https://oauth.tpu.ru/user с Bearer token → профиль
  //   5. Find-or-create User → JWT

  async tpuLogin(
    code: string,
    codeVerifier: string,
    state?: string,
  ): Promise<{ user: AuthUser; accessToken: string; refreshToken: string }> {
    const clientId = this.configService.get<string>("tpu.clientId") ?? "";
    const clientSecret =
      this.configService.get<string>("tpu.clientSecret") ?? "";
    const redirectUri = this.configService.get<string>("tpu.redirectUri") ?? "";
    const apiKey = this.configService.get<string>("tpu.apiKey") ?? "";

    // OAuth не настроен — понятная ошибка, не крэш
    if (!clientId || !clientSecret) {
      this.logger.warn(
        "TPU OAuth: client_id/client_secret пустые — OAuth не настроен",
      );
      throw new NotImplementedException(
        "TPU OAuth не настроен: заполните TPU_OAUTH_CLIENT_ID и TPU_OAUTH_CLIENT_SECRET в .env. " +
          "Пока используйте /api/auth/test-login",
      );
    }

    // Step 1: обмен code → access_token (GET по доке ТПУ)
    const tokenData = await this.exchangeCodeForToken(
      code,
      codeVerifier,
      state,
      clientId,
      clientSecret,
      redirectUri,
    );

    if (!tokenData.access_token) {
      const errMsg = tokenData.error
        ? ` (${tokenData.error}: ${tokenData.error_description ?? ""})`
        : "";
      throw new UnauthorizedException(`TPU OAuth: токен не получен${errMsg}`);
    }

    this.logger.log("TPU OAuth: access_token получен");

    // Step 2: получение профиля (GET https://oauth.tpu.ru/user)
    const profile = await this.fetchTpuProfile(tokenData.access_token, apiKey);

    // Step 3: find-or-create пользователя
    const user = await this.findOrCreateUserFromTpu(profile, tokenData);

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      role: user.role as UserRole,
    };

    this.logger.log(
      `✓ TPU OAuth login: ${user.email} (tpuId=${user.tpuId ?? "—"})`,
    );
    return {
      user: authUser,
      accessToken: await this.generateAccessToken(authUser),
      refreshToken: await this.generateRefreshToken(authUser),
    };
  }

  // ─── Refresh ──────────────────────────────────────────────────────────────

  async refresh(
    refreshToken: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    try {
      const payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.configService.get<string>("jwt.refreshSecret"),
      });

      const authUser: AuthUser = {
        id: payload.sub,
        email: payload.email,
        role: payload.role as UserRole,
      };

      return {
        accessToken: await this.generateAccessToken(authUser),
        refreshToken: await this.generateRefreshToken(authUser),
      };
    } catch {
      throw new UnauthorizedException("Невалидный refresh-токен");
    }
  }

  // ─── Private: TPU OAuth helpers ───────────────────────────────────────────

  /**
   * Обмен authorization code на access_token.
   *
   * По документации ТПУ — метод GET (не POST!), параметры в query string.
   * URL: https://oauth.tpu.ru/access_token
   *
   * Параметры (обязательные по доке ТПУ):
   *   client_id, client_secret, code, state, grant_type, redirect_uri
   *
   * code_verifier (PKCE) — не упоминается в доках ТПУ, но передаём на случай
   * если сервер поддерживает PKCE. Если нет — проигнорирует.
   */
  private async exchangeCodeForToken(
    code: string,
    codeVerifier: string,
    state: string | undefined,
    clientId: string,
    clientSecret: string,
    redirectUri: string,
  ): Promise<TpuTokenResponse> {
    const params = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    });

    // state обязателен по доке ТПУ — передаём если есть
    if (state) {
      params.set("state", state);
    }

    // code_verifier (PKCE) — дока ТПУ не упоминает, но фронт его генерирует.
    // Сервер либо проверит (если поддерживает PKCE), либо проигнорирует.
    if (codeVerifier) {
      params.set("code_verifier", codeVerifier);
    }

    const url = `${TPU_TOKEN_URL}?${params.toString()}`;

    try {
      const res = await fetch(url, { method: "GET" });

      const data = (await res.json()) as TpuTokenResponse;

      if (!res.ok) {
        this.logger.error(
          `TPU token exchange failed: ${res.status} ${data.error ?? ""} ${data.error_description ?? ""}`,
        );
      }

      return data;
    } catch (err) {
      this.logger.error(
        `TPU token exchange network error: ${(err as Error).message}`,
      );
      throw new UnauthorizedException(
        `TPU OAuth: не удалось подключиться к ${TPU_TOKEN_URL}`,
      );
    }
  }

  /**
   * Получение профиля пользователя из TPU.
   *
   * По документации ТПУ — GET https://oauth.tpu.ru/user
   * Header: Authorization: Bearer <access_token>
   */
  private async fetchTpuProfile(
    accessToken: string,
    apiKey: string,
  ): Promise<TpuProfile> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
    };
    if (apiKey) {
      headers["X-API-Key"] = apiKey;
    }

    try {
      const res = await fetch(TPU_USER_URL, { headers });

      if (!res.ok) {
        this.logger.error(`TPU /user failed: ${res.status}`);
        throw new UnauthorizedException(
          `TPU OAuth: ошибка получения профиля (${res.status})`,
        );
      }

      const profile = (await res.json()) as TpuProfile;

      // ← ДОБАВИТЬ ЭТУ СТРОКУ:
      this.logger.log(
        `TPU /user raw response: ${JSON.stringify(profile, null, 2)}`,
      );

      return profile;
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      this.logger.error(`TPU /user network error: ${(err as Error).message}`);
      throw new UnauthorizedException(
        "TPU OAuth: не удалось получить профиль пользователя",
      );
    }
  }

  /**
   * Find-or-create пользователя в БД по данным профиля TPU.
   *
   * Сопоставление: по tpuId (user_id/lichnost_id из TPU), затем по email.
   * Если не найден — создаётся новый (passwordHash='', OAuth-only, role=USER).
   */
  private async findOrCreateUserFromTpu(
    profile: TpuProfile,
    tokenData: TpuTokenResponse,
  ) {
    // TPU возвращает user_id и lichnost_id в token response и/или в /user
    const tpuIdRaw =
      profile.id ??
      profile.user_id ??
      profile.lichnost_id ??
      tokenData.user_id ??
      tokenData.lichnost_id;
    const tpuId = tpuIdRaw ? Number(tpuIdRaw) : null;

    const email = String(profile.email ?? "")
      .toLowerCase()
      .trim();
    const firstName =
      profile.firstName ?? profile.first_name ?? profile.given_name ?? "";
    const lastName =
      profile.lastName ?? profile.last_name ?? profile.family_name ?? "";
    const middleName = profile.middleName ?? profile.middle_name ?? null;
    const group =
      profile.group ?? profile.studyInfo?.data?.studies?.[0]?.gruppa ?? null;
    const faculty =
      profile.faculty ??
      profile.studyInfo?.data?.studies?.[0]?.department ??
      null;

    if (!tpuId && !email) {
      throw new BadRequestException(
        "TPU OAuth: профиль не содержит ни id, ни email — невозможно создать пользователя",
      );
    }

    // Ищем по tpuId, затем по email
    let user = null as null | {
      id: number;
      email: string;
      passwordHash: string;
      firstName: string;
      lastName: string;
      middleName: string | null;
      username: string | null;
      role: string;
      group: string | null;
      faculty: string | null;
      totalPoints: number;
      lifetimePoints: number;
      tpuId: number | null;
      createdAt: Date;
      updatedAt: Date;
    };

    if (tpuId) {
      user = await this.prisma.user.findFirst({ where: { tpuId } });
    }
    if (!user && email) {
      user = await this.prisma.user.findUnique({ where: { email } });
    }

    if (user) {
      // Обновляем данные из TPU (баллы и роль НЕ затираем)
      user = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          ...(tpuId && { tpuId }),
          ...(email && { email }),
          ...(firstName && { firstName }),
          ...(lastName && { lastName }),
          ...(middleName != null && { middleName }),
          ...(group != null && { group }),
          ...(faculty != null && { faculty }),
        },
      });
      this.logger.log(`TPU OAuth: обновлён пользователь #${user.id}`);
    } else {
      user = await this.prisma.user.create({
        data: {
          email: email || `tpu_${tpuId}@tpu.ru`,
          passwordHash: "",
          firstName: firstName || "Студент",
          lastName: lastName || "ТПУ",
          middleName: middleName || null,
          ...(tpuId && { tpuId }),
          group: group || null,
          faculty: faculty || null,
          role: "USER",
          totalPoints: 0,
          lifetimePoints: 0,
        },
      });
      this.logger.log(
        `TPU OAuth: создан пользователь #${user.id} (${user.email})`,
      );
    }

    return user;
  }

  // ─── Private: JWT helpers ─────────────────────────────────────────────────

  private async generateAccessToken(user: AuthUser): Promise<string> {
    return this.jwtService.signAsync(
      { sub: user.id, email: user.email, role: user.role },
      {
        secret: this.configService.get<string>("jwt.accessSecret"),
        expiresIn: this.configService.get<string>("jwt.accessTtl") as any,
      },
    );
  }

  private async generateRefreshToken(user: AuthUser): Promise<string> {
    return this.jwtService.signAsync(
      { sub: user.id, email: user.email, role: user.role, type: "refresh" },
      {
        secret: this.configService.get<string>("jwt.refreshSecret"),
        expiresIn: this.configService.get<string>("jwt.refreshTtl") as any,
      },
    );
  }
}
