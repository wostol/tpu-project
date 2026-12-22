import { Module } from "@nestjs/common";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";
import { AuthModule } from "../auth/auth.module";

/**
 * UsersModule — HTTP-модуль пользователей (B-031).
 * B-025: UsersService читает только через порты.
 */
@Module({
  imports: [RepositoriesModule, AuthModule],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
