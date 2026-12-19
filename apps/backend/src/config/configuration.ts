/**
 * Типизированный доступ к переменным окружения.
 */
export interface IAppConfig {
  database: { url: string };
  jwt: {
    accessSecret: string;
    refreshSecret: string;
    accessTtl: string;
    refreshTtl: string;
  };
  cookie: {
    secure: boolean;
    sameSite: "strict" | "lax" | "none";
    domain: string;
  };
  cors: { origins: string[] };
  app: {
    port: number;
    nodeEnv: "development" | "production" | "test";
  };
  /** В1 (аудит): тестовый вход по email/password — только для разработки. */
  auth: { testLoginEnabled: boolean };
  /** С5 (аудит): Swagger UI — только по явному флагу (прод молчит). */
  swagger: { enabled: boolean };
  tpu: {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    apiKey: string;
    /** api.tpu.ru/v2/student/info-short — данные об учёбе (факультет, группа). */
    studentInfoUrl: string;
    /** api.tpu.ru/v2/client/user/auth/info — резервный источник личности. */
    authInfoUrl: string;
  };
  adminEmails: string[];
  /** T-502: лимиты rate-limit (дефолт — ТЗ IS.04.01: 100/мин с IP). */
  throttle: { ttlMs: number; limit: number };
  /** Р4 (B-203, D22): корпоративный SMTP ТПУ с сервисного аккаунта. */
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    from: string;
    fromName: string;
  };
}

export const configuration = (): IAppConfig => ({
  database: {
    url: process.env.DATABASE_URL ?? "",
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? "",
    refreshSecret: process.env.JWT_REFRESH_SECRET ?? "",
    accessTtl: process.env.JWT_ACCESS_TTL ?? "15m",
    refreshTtl: process.env.JWT_REFRESH_TTL ?? "7d",
  },
  cookie: {
    secure: process.env.COOKIE_SECURE === "true",
    sameSite:
      (process.env.COOKIE_SAMESITE as "strict" | "lax" | "none") ?? "lax",
    domain: process.env.COOKIE_DOMAIN ?? "",
  },
  cors: {
    origins: (process.env.CORS_ORIGIN ?? "http://localhost:5173")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  },
  app: {
    port: parseInt(process.env.PORT ?? "3000", 10),
    nodeEnv:
      (process.env.NODE_ENV as "development" | "production" | "test") ??
      "development",
  },
  auth: {
    // В1: по умолчанию ВЫКЛ — в прод не включать (эндпоинт 404).
    testLoginEnabled: process.env.AUTH_TEST_LOGIN_ENABLED === "true",
  },
  swagger: {
    // С5: по умолчанию ВЫКЛ — схема API не торчит наружу в проде.
    enabled: process.env.SWAGGER_ENABLED === "true",
  },
  tpu: {
    clientId: process.env.TPU_OAUTH_CLIENT_ID ?? "",
    clientSecret: process.env.TPU_OAUTH_CLIENT_SECRET ?? "",
    redirectUri: process.env.TPU_OAUTH_REDIRECT_URI ?? "",
    apiKey: process.env.TPU_API_KEY ?? "",
    // Пустое значение в .env → используется дефолт (||, не ??).
    studentInfoUrl:
      process.env.TPU_STUDENT_INFO_URL ||
      "https://api.tpu.ru/v2/student/info-short",
    authInfoUrl:
      process.env.TPU_AUTH_INFO_URL ||
      "https://api.tpu.ru/v2/client/user/auth/info",
  },
  adminEmails: (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean),
  throttle: {
    // B-030 (ТЗ IS.04.01): ≤100 запросов/мин с IP. THROTTLE_LIMIT поднимают
    // только для нагрузочных прогонов k6 (T-502) — с одного IP.
    ttlMs: parseInt(process.env.THROTTLE_TTL_MS ?? "60000", 10),
    limit: parseInt(process.env.THROTTLE_LIMIT ?? "100", 10),
  },
  smtp: {
    // Пустой host → режим LOG: письма рендерятся и пишутся в лог (DoD Р4).
    host: process.env.SMTP_HOST ?? "",
    port: parseInt(process.env.SMTP_PORT ?? "587", 10),
    secure: process.env.SMTP_SECURE === "true",
    user: process.env.SMTP_USER ?? "",
    pass: process.env.SMTP_PASS ?? "",
    from: process.env.SMTP_FROM ?? "sportclub@tpu.ru",
    fromName: process.env.SMTP_FROM_NAME ?? "Спортклуб ТПУ",
  },
});
