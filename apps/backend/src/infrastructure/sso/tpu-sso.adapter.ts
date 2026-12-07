import { Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { SsoUser, TpuSsoPort } from "../../application/ports/sso.port";

/**
 * TpuSsoAdapter — anti-corruption layer для SSO ТПУ (B-029).
 *
 * Задача (дорожная карта): «Когда подключите реальный OAuth ТПУ, нельзя
 * тащить их DTO в домен». Весь протокол ТПУ (endpoint'ы, форматы ответов,
 * кодировка полей) инкапсулирован ЗДЕСЬ. Наружу — только доменный SsoUser.
 * Если ТПУ сменит протокол — меняется только этот адаптер.
 *
 * Flow по документации ТПУ (https://devdocs.tpu.ru):
 *   1. Фронт редиректит на https://oauth.tpu.ru/authorize (GET)
 *   2. TPU возвращает code + state на redirect_uri
 *   3. GET https://oauth.tpu.ru/access_token?client_id=...&code=...
 *   4. GET https://oauth.tpu.ru/user с Bearer token
 */

const TPU_TOKEN_URL = "https://oauth.tpu.ru/access_token";
const TPU_USER_URL = "https://oauth.tpu.ru/user";

/** Сырой ответ ТПУ на обмен code → token (НЕ покидает адаптер). */
interface TpuTokenResponse {
  access_token?: string;
  refresh_token?: string;
  user_id?: number | string;
  lichnost_id?: number | string;
  error?: string;
  error_description?: string;
  [key: string]: unknown;
}

/** Сырой профиль из /user (НЕ покидает адаптер). */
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
  studyInfo?: {
    data?: {
      studies?: Array<{ gruppa?: string; department?: string }>;
    };
  };
  [key: string]: unknown;
}

@Injectable()
export class TpuSsoAdapter implements TpuSsoPort {
  private readonly logger = new Logger(TpuSsoAdapter.name);

  constructor(private readonly config: ConfigService) {}

  async getUserByCode(
    code: string,
    codeVerifier: string,
    state?: string,
  ): Promise<SsoUser> {
    const clientId = this.config.get<string>("tpu.clientId") ?? "";
    const clientSecret = this.config.get<string>("tpu.clientSecret") ?? "";
    const redirectUri = this.config.get<string>("tpu.redirectUri") ?? "";
    const apiKey = this.config.get<string>("tpu.apiKey") ?? "";

    // OAuth не настроен — понятная ошибка, не крэш (B-011).
    if (!clientId || !clientSecret) {
      this.logger.warn(
        "TPU OAuth: client_id/client_secret пустые — OAuth не настроен",
      );
      throw new UnauthorizedException(
        "TPU OAuth не настроен: заполните TPU_OAUTH_CLIENT_ID и TPU_OAUTH_CLIENT_SECRET в .env. " +
          "Пока используйте /api/auth/test-login",
      );
    }

    // Шаг 1: обмен code → access_token (GET по доке ТПУ).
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

    // Шаг 2: профиль пользователя.
    const profile = await this.fetchTpuProfile(tokenData.access_token, apiKey);

    // Шаг 3: маппинг в доменный SsoUser — вся логика ТПУ осталась здесь.
    return this.toSsoUser(profile, tokenData);
  }

  // ─── Протокол ТПУ (детали не покидают адаптер) ───────────────────────────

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
    if (state) params.set("state", state);
    // PKCE: дока ТПУ не упоминает, но фронт генерирует — передаём на случай поддержки.
    if (codeVerifier) params.set("code_verifier", codeVerifier);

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

  private async fetchTpuProfile(
    accessToken: string,
    apiKey: string,
  ): Promise<TpuProfile> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
    };
    if (apiKey) headers["X-API-Key"] = apiKey;

    try {
      const res = await fetch(TPU_USER_URL, { headers });
      if (!res.ok) {
        this.logger.error(`TPU /user failed: ${res.status}`);
        throw new UnauthorizedException(
          `TPU OAuth: ошибка получения профиля (${res.status})`,
        );
      }
      return (await res.json()) as TpuProfile;
    } catch (err) {
      if (err instanceof UnauthorizedException) throw err;
      this.logger.error(`TPU /user network error: ${(err as Error).message}`);
      throw new UnauthorizedException(
        "TPU OAuth: не удалось получить профиль пользователя",
      );
    }
  }

  /** Маппинг DTO ТПУ → доменный SsoUser (суть anti-corruption layer). */
  private toSsoUser(profile: TpuProfile, token: TpuTokenResponse): SsoUser {
    const tpuIdRaw =
      profile.id ??
      profile.user_id ??
      profile.lichnost_id ??
      token.user_id ??
      token.lichnost_id;
    const tpuId = tpuIdRaw != null ? String(tpuIdRaw) : null;

    const email = profile.email
      ? String(profile.email).toLowerCase().trim()
      : null;

    return {
      tpuId,
      email,
      firstName:
        profile.firstName ?? profile.first_name ?? profile.given_name ?? "",
      lastName:
        profile.lastName ?? profile.last_name ?? profile.family_name ?? "",
      middleName: profile.middleName ?? profile.middle_name ?? null,
      group:
        profile.group ?? profile.studyInfo?.data?.studies?.[0]?.gruppa ?? null,
      faculty:
        profile.faculty ??
        profile.studyInfo?.data?.studies?.[0]?.department ??
        null,
    };
  }
}
