import { Module } from '@nestjs/common'
import { APP_FILTER, APP_GUARD } from '@nestjs/core'
import { ServeStaticModule } from '@nestjs/serve-static'
import { join } from 'path'
import { ConfigModule } from './config/config.module'
import { PrismaModule } from './prisma/prisma.module'
import { AuthModule } from './auth/auth.module'
import { UsersModule } from './users/users.module'
import { EventsModule } from './events/events.module'
import { ShopModule } from './shop/shop.module'
import { LevelsModule } from './levels/levels.module'
import { AnalyticsModule } from './analytics/analytics.module'
import { AdminEmailsModule } from './admin-emails/admin-emails.module'
import { JwtAuthGuard } from './common/guards/jwt-auth.guard'
import { RolesGuard } from './common/guards/roles.guard'
import { HttpExceptionFilter } from './common/filters/http-exception.filter'

/**
 * AppModule — корневой модуль admin-backend.
 *
 * Структура полностью повторяет apps/backend/src/app.module.ts (wostol):
 *   - ConfigModule (@Global, Joi-валидация env)
 *   - PrismaModule (@Global, PrismaService с lifecycle-хуками)
 *   - AuthModule (@Global, JwtModule + JwtStrategy)
 *   - FeatureModules: Users, Events, Shop, Levels, Analytics, AdminEmails
 *
 * Глобально регистрируются (через APP_GUARD):
 *   - JwtAuthGuard — проверяет JWT во всех эндпоинтах, кроме @Public()
 *   - RolesGuard — проверяет @Roles('ADMIN') на защищённых эндпоинтах
 *
 * Итого: все эндпоинты под /api/* требуют JWT + role=ADMIN.
 * Публичные: только /api/auth/test-login, /api/auth/refresh, /api/auth/logout.
 */
@Module({
  imports: [
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), 'uploads'),
      serveRoot: '/uploads',
      serveStaticOptions: { index: false, maxAge: '7d' },
    }),
    ConfigModule,
    PrismaModule,
    AuthModule,
    UsersModule,
    EventsModule,
    ShopModule,
    LevelsModule,
    AnalyticsModule,
    AdminEmailsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
