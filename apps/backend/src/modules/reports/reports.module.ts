import { Module } from "@nestjs/common";
import { ReportsController } from "./reports.controller";
import { ReportsService } from "./reports.service";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";
import { AuthModule } from "../auth/auth.module";

/**
 * ReportsModule — HTTP-модуль отчётов (B-031).
 * B-022: экспорт бонусов физ-ры (JSON/CSV/XLSX) для кафедры ФФК.
 */
@Module({
  imports: [RepositoriesModule, AuthModule],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
