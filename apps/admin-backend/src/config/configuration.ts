export interface IAppConfig {
  database: {
    url: string
  }
  jwt: {
    accessSecret: string
    refreshSecret: string
    accessTtl: string
    refreshTtl: string
  }
  cookie: {
    secure: boolean
    sameSite: 'strict' | 'lax' | 'none'
    domain: string
  }
  cors: {
    origins: string[]
  }
  app: {
    port: number
    nodeEnv: 'development' | 'production' | 'test'
  }
  tpu: {
    clientId: string
    clientSecret: string
    apiKey: string
    redirectUri: string
    oauthBaseUrl: string
    tokenPath: string
    userInfoPath: string
    apiBaseUrl: string
    studyInfoPath: string
    /** Полный URL token endpoint: `${oauthBaseUrl}${tokenPath}` */
    tokenEndpoint: string
    /** Полный URL user info: `${oauthBaseUrl}${userInfoPath}` */
    userInfoEndpoint: string
    /** Полный URL study info: `${apiBaseUrl}${studyInfoPath}` */
    studyInfoEndpoint: string
  }
  adminEmails: string[]
}

export const configuration = (): IAppConfig => {
  const oauthBaseUrl = process.env.TPU_OAUTH_BASE_URL ?? 'https://oauth.tpu.ru'
  const tokenPath = process.env.TPU_TOKEN_PATH ?? '/access_token'
  const userInfoPath = process.env.TPU_USER_INFO_PATH ?? '/user'
  const apiBaseUrl = process.env.TPU_API_BASE_URL ?? 'https://api.tpu.ru'
  const studyInfoPath = process.env.TPU_STUDY_INFO_PATH ?? '/v2/study'

  return {
    database: {
      url: process.env.DATABASE_URL ?? '',
    },
    jwt: {
      accessSecret: process.env.JWT_ACCESS_SECRET ?? '',
      refreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
      accessTtl: process.env.JWT_ACCESS_TTL ?? '15m',
      refreshTtl: process.env.JWT_REFRESH_TTL ?? '7d',
    },
    cookie: {
      secure: process.env.COOKIE_SECURE === 'true',
      sameSite: (process.env.COOKIE_SAMESITE as 'strict' | 'lax' | 'none') ?? 'lax',
      domain: process.env.COOKIE_DOMAIN ?? '',
    },
    cors: {
      origins: (process.env.CORS_ORIGIN ?? 'http://localhost:5173')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    },
    app: {
      port: parseInt(process.env.PORT ?? '3001', 10),
      nodeEnv: (process.env.NODE_ENV as 'development' | 'production' | 'test') ?? 'development',
    },
    tpu: {
      clientId: process.env.TPU_CLIENT_ID ?? '',
      clientSecret: process.env.TPU_CLIENT_SECRET ?? '',
      apiKey: process.env.TPU_API_KEY ?? '',
      redirectUri: process.env.TPU_REDIRECT_URI ?? 'http://localhost:5173/auth/callback',
      oauthBaseUrl,
      tokenPath,
      userInfoPath,
      apiBaseUrl,
      studyInfoPath,
      tokenEndpoint: `${oauthBaseUrl}${tokenPath}`,
      userInfoEndpoint: `${oauthBaseUrl}${userInfoPath}`,
      studyInfoEndpoint: `${apiBaseUrl}${studyInfoPath}`,
    },
    adminEmails: (process.env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  }
}
