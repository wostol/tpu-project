import * as Joi from 'joi'

export const envValidationSchema = Joi.object({
  DATABASE_URL: Joi.string().required(),

  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_TTL: Joi.string().default('15m'),
  JWT_REFRESH_TTL: Joi.string().default('7d'),

  COOKIE_SECURE: Joi.boolean().default(false),
  COOKIE_SAMESITE: Joi.string().valid('strict', 'lax', 'none').default('lax'),
  COOKIE_DOMAIN: Joi.string().allow('').default(''),

  CORS_ORIGIN: Joi.string().required(),

  PORT: Joi.number().default(3001),
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),

  // TPU OAuth — основные креды (можно пустыми на старте, но тогда /api/auth/login
  // будет возвращать 503 Service Unavailable)
  TPU_CLIENT_ID: Joi.string().allow('').default(''),
  TPU_CLIENT_SECRET: Joi.string().allow('').default(''),
  TPU_API_KEY: Joi.string().allow('').default(''),
  TPU_REDIRECT_URI: Joi.string()
    .default('http://localhost:5173/auth/callback'),

  // TPU OAuth endpoints — с дефолтами
  TPU_OAUTH_BASE_URL: Joi.string().default('https://oauth.tpu.ru'),
  TPU_TOKEN_PATH: Joi.string().default('/access_token'),
  TPU_USER_INFO_PATH: Joi.string().default('/user'),
  TPU_API_BASE_URL: Joi.string().default('https://api.tpu.ru'),
  TPU_STUDY_INFO_PATH: Joi.string().default('/v2/study'),

  ADMIN_EMAILS: Joi.string().allow('').default(''),
})
