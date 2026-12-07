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
  // api.tpu.ru — необязательные оверрайды URL (дефолты в configuration.ts)
  TPU_STUDENT_INFO_URL: Joi.string().allow("").default(""),
  TPU_AUTH_INFO_URL: Joi.string().allow("").default(""),

  // Admin emails
  ADMIN_EMAILS: Joi.string().allow("").default(""),
});
