import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import axios, { type AxiosInstance } from 'axios'
import type { IAppConfig } from '../config/configuration'

/**
 * TpuOauthService — низкоуровневые вызовы к TPU OAuth2 / TPU API.
 *
 * Три шага:
 *   1. exchangeCodeForToken(code, codeVerifier, redirectUri)
 *      POST на TPU token endpoint с grant_type=authorization_code.
 *   2. getUserInfo(accessToken, tokenType)
 *      Параллельные GET на user-info и study-info endpoints,
 *      заголовок `apiKey: <TPU_API_KEY>` обязателен на обоих.
 *   3. transformTpuUser(raw)
 *      Преобразует ответ TPU в плоскую структуру { email, firstName, ... }.
 *
 * Все эндпоинты и clientId/secret берутся из ConfigService (env vars).
 */
@Injectable()
export class TpuOauthService {
  private readonly logger = new Logger(TpuOauthService.name)
  private readonly tpuApi: AxiosInstance

  constructor(private readonly configService: ConfigService) {
    // axios-инстанс с `apiKey` заголовком — используется для user-info и study-info.
    // Token endpoint вызывается отдельным axios.post (form-urlencoded).
    this.tpuApi = axios.create({
      headers: {
        apiKey: this.configService.get<string>('tpu.apiKey') ?? '',
      },
    })
  }

  /** Проверяет, сконфигурирован ли TPU OAuth (clientId/secret/apiKey не пустые). */
  isConfigured(): boolean {
    const tpu = this.configService.get<IAppConfig['tpu']>('tpu')
    return Boolean(tpu && tpu.clientId && tpu.clientSecret && tpu.apiKey)
  }

  /**
   * Шаг 1: обмен authorization_code на access_token.
   * Возвращает { access_token, token_type, expires_in, refresh_token? }.
   */
  async exchangeCodeForToken(
    code: string,
    codeVerifier: string,
    redirectUri: string,
  ): Promise<TpuTokenResponse> {
    const tpu = this.configService.get<IAppConfig['tpu']>('tpu')!
    if (!this.isConfigured()) {
      throw new ServiceUnavailableException(
        'TPU OAuth не сконфигурирован. Заполните TPU_CLIENT_ID, TPU_CLIENT_SECRET, TPU_API_KEY в .env',
      )
    }

    const params = new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: tpu.clientId,
      client_secret: tpu.clientSecret,
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    })

    const response = await axios.post<TpuTokenResponse>(
      tpu.tokenEndpoint,
      params.toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' } },
    )
    return response.data
  }

  /**
   * Шаг 2: получение профиля пользователя с OAuth-сервера TPU.
   * Запрос к /user — с заголовком Authorization: Bearer <token>.
   * apiKey НЕ нужен для запросов к oauth.tpu.ru — он только для api.tpu.ru.
   *
   * Study info (факультет, группа) запрашивается опционально — если
   * TPU API недоступен или возвращает ошибку, продолжаем без него.
   */
  async getUserInfo(
    accessToken: string,
    tokenType: string,
  ): Promise<TpuRawUser> {
    const tpu = this.configService.get<IAppConfig['tpu']>('tpu')!
    const authHeader = `${tokenType} ${accessToken}`

    // Запрос к oauth.tpu.ru/user — только Authorization, без apiKey
    const userRes = await axios.get(tpu.userInfoEndpoint, {
      headers: { Authorization: authHeader },
    })

    // Study info — опционально, через api.tpu.ru с apiKey
    let studyData: unknown = null
    try {
      const studyRes = await this.tpuApi.get(tpu.studyInfoEndpoint, {
        headers: { Authorization: authHeader },
      })
      studyData = studyRes.data
    } catch (err) {
      this.logger.warn(
        `Study info fetch failed (continuing without): ${err instanceof Error ? err.message : err}`,
      )
    }

    return {
      userInfo: userRes.data,
      studyInfo: studyData as TpuStudyInfo | null,
    }
  }

  /**
   * Шаг 3: преобразование «сырого» ответа TPU в плоскую структуру.
   * Study info может быть null — тогда faculty/group/course остаются undefined.
   */
  transformTpuUser(raw: TpuRawUser): TransformedTpuUser {
    const { userInfo, studyInfo } = raw

    const studies =
      (studyInfo && (studyInfo as TpuStudyInfo)?.data?.studies) ?? []
    const mainStudy = studies.find((s) => s.record_book_number) ?? studies[0]

    const email = String(userInfo.email ?? '').toLowerCase()
    if (!email) {
      throw new Error('TPU вернул пользователя без email — не можем его создать')
    }

    return {
      email,
      username: userInfo.login ? String(userInfo.login) : undefined,
      firstName: String(userInfo.first_name ?? ''),
      lastName: String(userInfo.last_name ?? ''),
      middleName: userInfo.patronymic ? String(userInfo.patronymic) : undefined,
      tpuId: userInfo.user_id ? String(userInfo.user_id) : undefined,
      faculty: mainStudy?.department ? String(mainStudy.department) : undefined,
      group: mainStudy?.gruppa ? String(mainStudy.gruppa) : undefined,
      course: mainStudy?.admission_year
        ? new Date().getFullYear() - Number(mainStudy.admission_year) + 1
        : undefined,
    }
  }
}

// ─── Типы ответов TPU ───────────────────────────────────────────────────────

export interface TpuTokenResponse {
  access_token: string
  token_type: string
  expires_in: number
  refresh_token?: string
}

export interface TpuRawUser {
  userInfo: TpuUserInfo
  studyInfo: TpuStudyInfo | null
}

interface TpuUserInfo {
  login?: string
  email?: string
  first_name?: string
  last_name?: string
  patronymic?: string
  user_id?: number | string
}

interface TpuStudyInfo {
  data?: { studies?: TpuStudy[] }
}

interface TpuStudy {
  record_book_number?: string
  department?: string
  gruppa?: string
  admission_year?: number
}

export interface TransformedTpuUser {
  email: string
  username?: string
  firstName: string
  lastName: string
  middleName?: string
  tpuId?: string
  faculty?: string
  group?: string
  course?: number
}
