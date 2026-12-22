import { Module } from "@nestjs/common";
import { AdminController } from "./admin.controller";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";
import { AuthModule } from "../auth/auth.module";

/**
 * AdminModule — HTTP-модуль админ-справочников (B-031).
 *
 * B-023: CRUD справочников «Типы мероприятий», «Роли» (уровни — в
 * LevelsAdminController, категории — в ShopAdminController, правила —
 * в LevelsAdminController).
 * B-030: парольная политика + журнал аудита.
 */
@Module({
  imports: [RepositoriesModule, AuthModule],
  controllers: [AdminController],
})
export class AdminModule {}
