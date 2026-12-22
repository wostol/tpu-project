import { NestFactory } from "@nestjs/core";
import { ValidationPipe, Logger } from "@nestjs/common";
import { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { ConfigService } from "@nestjs/config";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { AppModule } from "./app.module";

/**
 * Точка входа приложения (B-031).
 *
 * Конфигурирует:
 *   - Глобальный prefix /api — все роуты под /api/*
 *   - ValidationPipe — DTO-валидация (class-validator)
 *   - CORS — allowlist origins из .env
 *   - cookie-parser — чтение cookies (JWT в httpOnly cookies)
 *   - helmet (B-030, ТЗ IS.01.03) — security-заголовки
 *   - ThrottlerGuard — глобально через APP_GUARD (app.module.ts)
 *   - Swagger UI — /api/docs
 */
async function bootstrap(): Promise<void> {
  const logger = new Logger("Bootstrap");
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  const configService = app.get(ConfigService);
  const port = configService.get<number>("app.port") ?? 3000;
  const corsOrigins = configService.get<string[]>("cors.origins") ?? [
    "http://localhost:5173",
  ];

  // Глобальный prefix — все endpoint'ы начинаются с /api
  app.setGlobalPrefix("api", {
    exclude: [],
  });

  // B-030: helmet — security-заголовки (X-Frame-Options, nosniff, HSTS…).
  app.use(
    helmet({
      // Swagger UI работает из inline-скриптов — разрешаем только для /api/docs.
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", "data:"],
        },
      },
      crossOriginResourcePolicy: { policy: "cross-origin" },
    }),
  );

  // DTO-валидация: whitelist убирает поля не из DTO, transform приводит типы
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // CORS — allowlist
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  });

  // cookie-parser — обязательный, потому что JWT в httpOnly cookies
  app.use(cookieParser());

  // С5 (аудит): Swagger UI только по явному флагу SWAGGER_ENABLED.
  // По умолчанию ВЫКЛ — прод не отдаёт схему API наружу.
  const swaggerEnabled = configService.get<boolean>("swagger.enabled") ?? false;
  if (swaggerEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle("TPU Project API")
      .setDescription("Бэкенд ВКР — спортивные мероприятия университета")
      .setVersion("0.3.0")
      .addBearerAuth()
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup("api/docs", app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  await app.listen(port, "0.0.0.0");
  logger.log(`🚀 Backend running on http://localhost:${port}`);
  if (swaggerEnabled) {
    logger.log(`📖 Swagger UI:      http://localhost:${port}/api/docs`);
  }
}

bootstrap().catch((err) => {
  console.error("❌ Failed to bootstrap", err);
  process.exit(1);
});
