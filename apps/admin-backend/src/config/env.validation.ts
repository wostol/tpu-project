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

  TPU_OAUTH_CLIENT_ID: Joi.string().allow('').default(''),
  TPU_OAUTH_CLIENT_SECRET: Joi.string().allow('').default(''),
  TPU_OAUTH_REDIRECT_URI: Joi.string().allow('').default(''),

  ADMIN_EMAILS: Joi.string().allow('').default(''),
})
