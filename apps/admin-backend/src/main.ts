import { NestFactory } from '@nestjs/core'
import { ValidationPipe, Logger } from '@nestjs/common'
import { NestExpressApplication } from '@nestjs/platform-express'
import cookieParser from 'cookie-parser'
import { ConfigService } from '@nestjs/config'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { AppModule } from './app.module'

/**
 * Точка входа admin-backend.
 *
 * Конфигурация (полностью повторяет apps/backend/src/main.ts):
 *   - Глобальный prefix /api
 *   - ValidationPipe (whitelist, transform)
 *   - CORS (allowlist из .env)
 *   - cookie-parser
 *   - Swagger UI на /api/docs
 *
 * JwtAuthGuard и RolesGuard регистрируются глобально в AppModule через APP_GUARD.
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger('Bootstrap')
  const app = await NestFactory.create<NestExpressApplication>(AppModule)

  const configService = app.get(ConfigService)
  const port = configService.get<number>('app.port') ?? 3001
  const corsOrigins =
    configService.get<string[]>('cors.origins') ?? ['http://localhost:5173']

  app.setGlobalPrefix('api')

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  )

  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })

  app.use(cookieParser())

  const swaggerConfig = new DocumentBuilder()
    .setTitle('TPU Project Admin API')
    .setDescription('Административный бэкенд ВКР — управление пользователями, мероприятиями, магазином, уровнями')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build()
  const document = SwaggerModule.createDocument(app, swaggerConfig)
  SwaggerModule.setup('api/docs', app, document, {
    swaggerOptions: { persistAuthorization: true },
  })

  await app.listen(port, '0.0.0.0')
  logger.log(`🚀 Admin backend running on http://localhost:${port}`)
  logger.log(`📖 Swagger UI:             http://localhost:${port}/api/docs`)
}

bootstrap().catch((err) => {
  console.error('❌ Failed to bootstrap', err)
  process.exit(1)
})
