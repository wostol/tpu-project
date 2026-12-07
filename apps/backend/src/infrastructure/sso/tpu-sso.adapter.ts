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
 *   4. GET https://oauth.tpu.ru/user с Bearer token → личность (id, ФИО, email)
 *   5. GET https://api.tpu.ru/v2/student/info-short → учёба (факультет,
 *      группа, зачётка). Требует ДВА заголовка одновременно:
 *        Authorization: {token_type} {access_token}
 *        apiKey: {TPU_API_KEY}
 *      (механизм проверен на старом бэкенде sibLions; ключ задаётся
 *      переменной TPU_API_KEY).
 *
 * Пункт 5 — обогащение профиля, а НЕ условие входа: если api.tpu.ru
 * недоступен или ключ не задан, вход всё равно состоится — пользователь
 * получит faculty/group=null. LoginViaTpuUseCase обновляет поля только
 * при наличии значения, поэтому при следующем успешном входе (или после
 * появления TPU_API_KEY) факультет и группа подтянутся и сохранятся в БД
 * без повторной регистрации.
 */

const TPU_TOKEN_URL = "https://oauth.tpu.ru/access_token";
const TPU_USER_URL = "https://oauth.tpu.ru/user";
/** Данные об учёбе (data.studies: факультет, группа, зачётка) — api.tpu.ru. */
const DEFAULT_STUDENT_INFO_URL = "https://api.tpu.ru/v2/student/info-short";
/** Резервный источник личности, если oauth.tpu.ru/user недоступен. */
const DEFAULT_AUTH_INFO_URL = "https://api.tpu.ru/v2/client/user/auth/info";
/** Таймаут запросов к api.tpu.ru — вход не должен подвисать. */
const TPU_API_TIMEOUT_MS = 10_000;

/** Сырой ответ ТПУ на обмен code → token (НЕ покидает адаптер). */
interface TpuTokenResponse {
  access_token?: string;
  refresh_token?: string;
  /** Обычно "Bearer" — нужен для заголовка Authorization к api.tpu.ru. */
  token_type?: string;
  user_id?: number | string;
  lichnost_id?: number | string;
  error?: string;
  error_description?: string;
  [key: string]: unknown;
}

/**
 * Одна запись об учёбе из /v2/student/info-short.
 * Пример реального ответа:
 *   { "message": "OK", "code": 200, "data": { "studies": [ {
 *       "gruppa": "8К32",
 *       "department": "Инженерная школа информационных технологий и робототехники",
 *       "department_short": "ИШИТР",
 *       "record_book_number": "8К32225",
 *       "status": "Учащийся", "status_id": 10,
 *       "admission_year": 2023,
 *       "qualification_level": "Бакалавр", ... } ] } }
 */
interface TpuStudy {
  gruppa?: string;
  department?: string;
  department_short?: string;
  record_book_number?: string;
  status?: string;
  status_id?: number;
  admission_year?: number;
  [key: string]: unknown;
}

interface TpuStudiesResponse {
  message?: string;
  code?: number;
  data?: { studies?: TpuStudy[] };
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
  patronymic?: string;
  /** Формат официальной доки oauth.tpu.ru/user: elements{familiya,imya,otchestvo}. */
  elements?: {
    familiya?: string;
    imya?: string;
    otchestvo?: string;
  };
  group?: string;
  faculty?: string;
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

    // Шаг 2: профиль пользователя (oauth.tpu.ru/user, фолбэк — auth/info).
    const profile = await this.fetchTpuProfile(tokenData, apiKey);

    // Шаг 3: данные об учёбе — факультет и группа из api.tpu.ru.
    // Сбой запроса НЕ срывает вход (см. комментарий класса).
    const studies = await this.fetchStudentStudies(tokenData, apiKey);

    // Шаг 4: маппинг в доменный SsoUser — вся логика ТПУ осталась здесь.
    return this.toSsoUser(profile, tokenData, studies);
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

  /**
   * Личность пользователя: основной источник — oauth.tpu.ru/user (рабочий
   * путь, менять нельзя); если он недоступен — резервный
   * api.tpu.ru/v2/client/user/auth/info с теми же заголовками api.tpu.ru.
   */
  private async fetchTpuProfile(
    token: TpuTokenResponse,
    apiKey: string,
  ): Promise<TpuProfile> {
    try {
      const res = await fetch(TPU_USER_URL, {
        headers: this.oauthHeaders(token),
      });
      if (res.ok) {
        return (await res.json()) as TpuProfile;
      }
      this.logger.error(`TPU /user failed: ${res.status}`);
    } catch (err) {
      this.logger.error(`TPU /user network error: ${(err as Error).message}`);
    }

    // Фолбэк: auth/info (тот же access_token, заголовки api.tpu.ru).
    const fallback = await this.fetchAuthInfo(token, apiKey);
    if (fallback) return fallback;

    throw new UnauthorizedException(
      "TPU OAuth: не удалось получить профиль пользователя",
    );
  }

  private async fetchAuthInfo(
    token: TpuTokenResponse,
    apiKey: string,
  ): Promise<TpuProfile | null> {
    const baseUrl =
      this.config.get<string>("tpu.authInfoUrl") || DEFAULT_AUTH_INFO_URL;
    const url = `${baseUrl}?suppress_response_code=0`;
    try {
      const res = await fetch(url, {
        headers: this.apiHeaders(token, apiKey),
        signal: this.timeoutSignal(),
      });
      const raw = await res.text();
      // suppress_response_code=0 — HTTP всегда 200, реальный код в теле (code).
      let json: Record<string, unknown> | null = null;
      try {
        json = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        json = null;
      }
      if (!res.ok) {
        this.logger.error(
          `TPU auth/info failed: HTTP ${res.status} ${this.truncate(raw)}`,
        );
        return null;
      }
      if (!json) {
        this.logger.error(`TPU auth/info: ответ не JSON ${this.truncate(raw)}`);
        return null;
      }
      const bodyCode = typeof json.code === "number" ? json.code : null;
      if (bodyCode != null && bodyCode !== 200) {
        this.logger.error(
          `TPU auth/info failed: code=${bodyCode} ${String(json.message ?? "")}`,
        );
        return null;
      }
      // Формат auth/info: {message, code, data: {...профиль}} — берём data;
      // на плоский формат отвечаем консервативно (проверка, что это не studies).
      const data = json?.data;
      if (
        data &&
        typeof data === "object" &&
        !("studies" in (data as object))
      ) {
        return data as TpuProfile;
      }
      return json as TpuProfile;
    } catch (err) {
      this.logger.error(
        `TPU auth/info network error: ${(err as Error).message}`,
      );
      return null;
    }
  }

  /**
   * Учёба пользователя: GET api.tpu.ru/v2/student/info-short.
   * Возвращает список studies или null (любой сбой = null, вход продолжается).
   */
  private async fetchStudentStudies(
    token: TpuTokenResponse,
    apiKey: string,
  ): Promise<TpuStudy[] | null> {
    const url =
      this.config.get<string>("tpu.studentInfoUrl") || DEFAULT_STUDENT_INFO_URL;

    if (!apiKey) {
      this.logger.warn(
        "TPU API: TPU_API_KEY не задан — факультет/группа не запрашиваются " +
          "(вход продолжится без них; заполните TPU_API_KEY в .env)",
      );
      return null;
    }

    try {
      const res = await fetch(url, {
        headers: this.apiHeaders(token, apiKey),
        signal: this.timeoutSignal(),
      });
      const raw = await res.text();
      if (!res.ok) {
        // Тело ошибки логируем — api.tpu.ru пишет причину в JSON
        // (message/code), без него 403 невозможно диагностировать.
        this.logger.error(
          `TPU student/info-short failed: HTTP ${res.status} ${this.truncate(raw)}`,
        );
        if (res.status === 403) {
          this.logger.warn(
            "TPU API 403: ключ распознан (неверный ключ даёт 404), но доступ " +
              "запрещён. Проверьте в https://api.tpu.ru/dashboard (МЕНЮ → Авторизация → " +
              "Oauth2 → Oauth2 Сервер): 1) IP этого сервера добавлен в доверенную зону; " +
              "2) у приложения есть доступ к /v2/student/info-short (статус «Доверенное " +
              "приложение» выдают сотрудники ТПУ по заявке).",
          );
        }
        return null;
      }
      let json: TpuStudiesResponse | null = null;
      try {
        json = JSON.parse(raw) as TpuStudiesResponse;
      } catch {
        json = null;
      }
      if (!json) {
        this.logger.error(
          `TPU student/info-short: ответ не JSON ${this.truncate(raw)}`,
        );
        return null;
      }
      // api.tpu.ru может отдать HTTP 200 с кодом ошибки в теле — проверяем.
      if (typeof json.code === "number" && json.code !== 200) {
        this.logger.error(
          `TPU student/info-short failed: code=${json.code} ${String(json.message ?? "")}`,
        );
        return null;
      }
      const studies = json?.data?.studies;
      if (!Array.isArray(studies)) {
        this.logger.error(
          "TPU student/info-short: неожиданный формат ответа (нет data.studies)",
        );
        return null;
      }
      this.logger.log(
        `TPU student/info-short: получено записей об учёбе — ${studies.length}`,
      );
      return studies;
    } catch (err) {
      this.logger.error(
        `TPU student/info-short network error: ${(err as Error).message} — вход без факультета/группы`,
      );
      return null;
    }
  }

  /** Заголовки к oauth.tpu.ru (классический Bearer). */
  private oauthHeaders(token: TpuTokenResponse): Record<string, string> {
    return {
      Authorization: `Bearer ${token.access_token ?? ""}`,
      Accept: "application/json",
    };
  }

  /**
   * Заголовки к api.tpu.ru — двойная схема из старого бэкенда (sibLions):
   * одновременно Authorization и apiKey. Проверено на живом API:
   * отсутствие apiKey → 400 «Не указан обязательный параметр „apiKey“»,
   * неверный apiKey → 404, валидный без прав → 403.
   */
  private apiHeaders(
    token: TpuTokenResponse,
    apiKey: string,
  ): Record<string, string> {
    const tokenType = token.token_type || "Bearer";
    const headers: Record<string, string> = {
      Authorization: `${tokenType} ${token.access_token ?? ""}`,
      Accept: "application/json",
    };
    if (apiKey) headers["apiKey"] = apiKey;
    return headers;
  }

  /** Тело ответа для логов — без секретов и без многострочных дампов. */
  private truncate(text: string, max = 300): string {
    const flat = text.replace(/\s+/g, " ").trim();
    return flat.length > max ? `${flat.slice(0, max)}…` : flat;
  }

  /** AbortSignal с таймаутом (unref — таймер не держит event loop). */
  private timeoutSignal(): AbortSignal {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TPU_API_TIMEOUT_MS);
    (timer as unknown as { unref?: () => void }).unref?.();
    return controller.signal;
  }

  /**
   * Выбор основной записи об учёбе. Приоритет:
   *   1) активная учёба (status_id=10 «Учащийся») с номером зачётки;
   *   2) активная учёба без зачётки;
   *   3) любая с зачёткой (логика старого бэкенда sibLions);
   *   4) первая попавшаяся.
   */
  private pickMainStudy(studies: TpuStudy[]): TpuStudy | null {
    if (studies.length === 0) return null;
    return (
      studies.find((s) => s.status_id === 10 && s.record_book_number) ??
      studies.find((s) => s.status_id === 10) ??
      studies.find((s) => s.record_book_number) ??
      studies[0]
    );
  }

  /** Маппинг DTO ТПУ → доменный SsoUser (суть anti-corruption layer). */
  private toSsoUser(
    profile: TpuProfile,
    token: TpuTokenResponse,
    studies: TpuStudy[] | null,
  ): SsoUser {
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

    // Факультет/группа: приоритет у свежих данных api.tpu.ru (studies),
    // поля профиля oauth — запасной вариант.
    const study = studies ? this.pickMainStudy(studies) : null;
    const group =
      study?.gruppa ?? (profile.group ? String(profile.group) : null);
    const faculty =
      study?.department ?? (profile.faculty ? String(profile.faculty) : null);
    if (study) {
      this.logger.log(
        `TPU studies: факультет="${faculty ?? "—"}", группа="${group ?? "—"}"`,
      );
    }

    return {
      tpuId,
      email,
      firstName:
        profile.firstName ??
        profile.first_name ??
        profile.given_name ??
        profile.elements?.imya ??
        "",
      lastName:
        profile.lastName ??
        profile.last_name ??
        profile.family_name ??
        profile.elements?.familiya ??
        "",
      middleName:
        profile.middleName ??
        profile.middle_name ??
        profile.patronymic ??
        profile.elements?.otchestvo ??
        null,
      group,
      faculty,
    };
  }
}
