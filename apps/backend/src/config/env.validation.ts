/**
 * Валидация переменных окружения при старте приложения.
 */
import * as Joi from "joi";

export const envValidationSchema = Joi.object({
  // База данных
  DATABASE_URL: Joi.string().required(),

  // JWT
  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_TTL: Joi.string().default("15m"),
  JWT_REFRESH_TTL: Joi.string().default("7d"),

  // Cookies
  COOKIE_SECURE: Joi.boolean().default(false),
  COOKIE_SAMESITE: Joi.string().valid("strict", "lax", "none").default("lax"),
  COOKIE_DOMAIN: Joi.string().allow("").default(""),

  // CORS
  CORS_ORIGIN: Joi.string().required(),

  // App
  PORT: Joi.number().default(3000),
  NODE_ENV: Joi.string()
    .valid("development", "production", "test")
    .default("development"),

  // В1 (аудит): тестовый вход — только разработка. По умолчанию ВЫКЛ;
  // в проде не включать: эндпоинт отвечает 404, брутфорс исключён.
  AUTH_TEST_LOGIN_ENABLED: Joi.boolean().default(false),
  // С5 (аудит): Swagger UI. По умолчанию ВЫКЛ — прод не отдаёт схему API.
  SWAGGER_ENABLED: Joi.boolean().default(false),

  // TPU OAuth — пустые пока сервер ТПУ не активен; заполнятся в .env
  TPU_OAUTH_CLIENT_ID: Joi.string().allow("").default(""),
  TPU_OAUTH_CLIENT_SECRET: Joi.string().allow("").default(""),
  TPU_OAUTH_REDIRECT_URI: Joi.string().allow("").default(""),
  TPU_API_KEY: Joi.string().allow("").default(""),
  // api.tpu.ru — необязательные оверрайды URL (дефолты в configuration.ts)
  TPU_STUDENT_INFO_URL: Joi.string().allow("").default(""),
  TPU_AUTH_INFO_URL: Joi.string().allow("").default(""),

  // Admin emails
  ADMIN_EMAILS: Joi.string().allow("").default(""),

  // T-502: лимиты rate-limit (дефолт — ТЗ IS.04.01). Поднимаются только
  // для нагрузочных прогонов k6 с одного IP (root/tests/load).
  THROTTLE_TTL_MS: Joi.number().default(60000),
  THROTTLE_LIMIT: Joi.number().default(100),

  // Р4 (B-203, D22): корпоративный SMTP ТПУ. Пустой SMTP_HOST — режим
  // LOG (письма в лог бэкенда); данные сервера запросить у ИТ ТПУ (§12.4).
  SMTP_HOST: Joi.string().allow("").default(""),
  SMTP_PORT: Joi.number().default(587),
  SMTP_SECURE: Joi.boolean().default(false),
  SMTP_USER: Joi.string().allow("").default(""),
  SMTP_PASS: Joi.string().allow("").default(""),
  SMTP_FROM: Joi.string().email().allow("").default("sportclub@tpu.ru"),
  SMTP_FROM_NAME: Joi.string().allow("").default("Спортклуб ТПУ"),
});
