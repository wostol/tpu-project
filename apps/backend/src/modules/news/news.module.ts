import { Module } from "@nestjs/common";
import { NewsController } from "./news.controller";
import { NewsService } from "./news.service";

/**
 * NewsModule — HTTP-модуль новостей (Этап Р3, F-131).
 *
 * StorageModule глобален (STORAGE_PORT доступен без импорта);
 * PrismaService — из глобального PrismaModule.
 */
@Module({
  controllers: [NewsController],
  providers: [NewsService],
})
export class NewsModule {}
