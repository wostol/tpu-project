import { Module } from "@nestjs/common";
import { LevelsController } from "./levels.controller";
import { LevelsAdminController } from "./levels-admin.controller";
import { LevelsService } from "./levels.service";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";
import { AuthModule } from "../auth/auth.module";

/**
 * LevelsModule — HTTP-модуль уровней (B-031).
 * B-023: админ-CRUD справочника «Уровни и призы» + «Правила начисления».
 */
@Module({
  imports: [RepositoriesModule, AuthModule],
  controllers: [LevelsController, LevelsAdminController],
  providers: [LevelsService],
})
export class LevelsModule {}
