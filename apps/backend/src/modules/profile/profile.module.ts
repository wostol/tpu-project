import { Module } from "@nestjs/common";
import { ProfileController } from "./profile.controller";
import { ProfileService } from "./profile.service";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";
import { ShopModule } from "../shop/shop.module";
import { AuthModule } from "../auth/auth.module";

/**
 * ProfileModule — HTTP-модуль профиля (B-031).
 * B-025: ProfileService читает данные только через порты.
 */
@Module({
  imports: [RepositoriesModule, ShopModule, AuthModule],
  controllers: [ProfileController],
  providers: [ProfileService],
})
export class ProfileModule {}
