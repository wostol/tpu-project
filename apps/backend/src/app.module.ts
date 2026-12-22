import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ThrottlerModule } from "@nestjs/throttler";
import { ConfigService } from "@nestjs/config";
import { ConfigModule } from "./config/config.module";
import { PrismaModule } from "./infrastructure/persistence/prisma/prisma.module";
import { RepositoriesModule } from "./infrastructure/persistence/prisma/repositories.module";
import { EventBusModule } from "./infrastructure/events/event-bus.module";
// Фаза 3 «почва» (I-001/I-002/I-003/I-007): все модули деградируют
// без Docker/Redis — приложение стартует как раньше.
import { RedisModule } from "./infrastructure/cache/redis.module";
import { QueueModule } from "./infrastructure/queue/queue.module";
// Р4 (B-203, D22): почта — SMTP ТПУ (шаблоны заказов + напоминание).
import { MailModule } from "./infrastructure/mail/mail.module";
import { StorageModule } from "./infrastructure/storage/storage.module";
import { MetricsModule } from "./infrastructure/metrics/metrics.module";
import { AuthModule } from "./modules/auth/auth.module";
import { UsersModule } from "./modules/users/users.module";
import { EventsModule } from "./modules/events/events.module";
import { ShopModule } from "./modules/shop/shop.module";
import { OrdersModule } from "./modules/orders/orders.module";
import { ProfileModule } from "./modules/profile/profile.module";
import { LevelsModule } from "./modules/levels/levels.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { TeamsModule } from "./modules/teams/teams.module";
import { ReportsModule } from "./modules/reports/reports.module";
import { NewsModule } from "./modules/news/news.module";
import { AdminModule } from "./modules/admin/admin.module";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";
import { ThrottlerGuard } from "@nestjs/throttler";
import { ServeStaticModule } from "@nestjs/serve-static";
import { join } from "path";

/**
 * AppModule — корневой модуль (B-031: Clean Architecture).
 *
 * Слои:
 *   modules/          — HTTP (контроллеры + DTO), 11 модулей
 *   application/      — use cases, порты, обработчики событий
 *   domain/           — чистый домен (агрегаты, события, scoring)
 *   infrastructure/   — Prisma-репозитории, SSO-адаптер, шина событий
 *   shared/           — Result (B-028), валидаторы
 *
 * Глобально:
 *   - ThrottlerGuard (B-030: ≤100 запросов/мин с IP, ТЗ IS.04.01)
 *   - JwtAuthGuard — все эндпоинты требуют JWT (@Public() для публичных)
 *     + idle timeout 15 минут (LastActivityService)
 *   - HttpExceptionFilter — единый формат ошибок + маппинг DomainError
 */
@Module({
  imports: [
    ServeStaticModule.forRoot({
      rootPath: join(process.cwd(), "uploads"),
      serveRoot: "/uploads",
      serveStaticOptions: { index: false, maxAge: "7d" },
    }),
    ConfigModule,
    // B-030 (ТЗ IS.04.01): rate limiting ≤100 запросов/мин с IP — дефолт
    // продакшена. Лимиты настраиваются env (T-502: нагрузочные прогоны k6
    // идут с одного IP — для них THROTTLE_LIMIT поднимается, прод не меняется).
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          name: "default",
          ttl: config.get<number>("throttle.ttlMs") ?? 60_000,
          limit: config.get<number>("throttle.limit") ?? 100,
        },
      ],
    }),
    PrismaModule,
    RepositoriesModule,
    EventBusModule,
    // Фаза 3: кеш+blacklist (I-001), очереди (I-002), S3 (I-003),
    // /api/metrics + глобальный MetricsInterceptor (I-007).
    RedisModule,
    QueueModule,
    MailModule,
    StorageModule,
    MetricsModule,
    AuthModule,
    UsersModule,
    EventsModule,
    ShopModule,
    OrdersModule,
    ProfileModule,
    LevelsModule,
    NotificationsModule,
    TeamsModule,
    ReportsModule,
    // Р3 (F-131/B-202): новости для ленты мероприятий (D1).
    NewsModule,
    AdminModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
