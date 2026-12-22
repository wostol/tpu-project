import { Module } from "@nestjs/common";
import { NewsController } from "./news.controller";
import { NewsAdminController } from "./news-admin.controller";
import { NewsService } from "./news.service";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";

/**
 * NewsModule — HTTP-модуль новостей (Этап Р3, F-131; Р4 — B-202: CRUD).
 *
 * RepositoriesModule — для AUDIT_LOG_REPOSITORY (AuditInterceptor на
 * админ-CRUD, B-030); StorageModule глобален (STORAGE_PORT без импорта);
 * PrismaService — из глобального PrismaModule.
 */
@Module({
  imports: [RepositoriesModule],
  controllers: [NewsController, NewsAdminController],
  providers: [NewsService],
})
export class NewsModule {}
