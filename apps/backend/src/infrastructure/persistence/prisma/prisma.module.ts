import { Global, Module } from "@nestjs/common";
import { PrismaService } from "./prisma.service";

/**
 * Глобальный модуль Prisma (инфраструктура, B-031).
 * @Global() — чтобы не импортировать PrismaModule в каждый FeatureModule.
 */
@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
