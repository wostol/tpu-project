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

  // TPU OAuth — пустые пока сервер ТПУ не активен; заполнятся в .env
  TPU_OAUTH_CLIENT_ID: Joi.string().allow("").default(""),
  TPU_OAUTH_CLIENT_SECRET: Joi.string().allow("").default(""),
  TPU_OAUTH_REDIRECT_URI: Joi.string().allow("").default(""),
  TPU_API_KEY: Joi.string().allow("").default(""),

  // Admin emails
  ADMIN_EMAILS: Joi.string().allow("").default(""),

  // --- Фаза 3: инфраструктура (I-001/I-003) --------------------------
  // Redis пуст по умолчанию → кеш/очереди работают на in-memory
  // fallback. Включение: REDIS_URL=redis://localhost:6379
  REDIS_URL: Joi.string()
    .uri({ scheme: ["redis", "rediss"] })
    .allow("")
    .default("")
    .messages({
      "string.uri": "REDIS_URL должен быть redis:// или rediss:// URL",
    }),

  // HTTP-кеш (I-001): рубильник + дефолтный TTL.
  CACHE_ENABLED: Joi.boolean().default(true),
  CACHE_DEFAULT_TTL_SEC: Joi.number().integer().min(1).default(60),

  // S3/MinIO (I-003): выключен по умолчанию → локальные uploads/.
  S3_ENABLED: Joi.boolean().default(false),
  S3_ENDPOINT: Joi.string()
    .allow("")
    .when("S3_ENABLED", {
      is: true,
      then: Joi.required(),
      otherwise: Joi.allow(""),
    }),
  S3_PUBLIC_URL: Joi.string()
    .allow("")
    .when("S3_ENABLED", {
      is: true,
      then: Joi.required(),
      otherwise: Joi.allow(""),
    }),
  S3_ACCESS_KEY: Joi.string().allow("").default(""),
  S3_SECRET_KEY: Joi.string().allow("").default(""),
  S3_BUCKET: Joi.string().default("tpu-shop"),
  S3_REGION: Joi.string().default("us-east-1"),
});
