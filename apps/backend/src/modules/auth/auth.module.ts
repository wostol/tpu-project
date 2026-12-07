import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { ConfigModule } from "../../config/config.module";
import { AuthController } from "./auth.controller";
import { AuthQueryService } from "./auth-query.service";
import { JwtStrategy } from "./strategies/jwt.strategy";
import { OptionalJwtAuthGuard } from "../../common/guards/optional-jwt-auth.guard";
import { TokenPairService } from "../../application/use-cases/auth/token-pair.service";
import { RefreshTokenUseCase } from "../../application/use-cases/auth/refresh-token.use-case";
import { LoginViaTpuUseCase } from "../../application/use-cases/auth/login-via-tpu.use-case";
import { TpuSsoAdapter } from "../../infrastructure/sso/tpu-sso.adapter";
import { TPU_SSO_PORT } from "../../application/ports/sso.port";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";
import { LastActivityService } from "../../infrastructure/security/last-activity.service";

/**
 * AuthModule — собирает всю инфраструктуру аутентификации (B-031).
 *
 * @Global() — JwtService и OptionalJwtAuthGuard доступны в любом модуле
 * без явного импорта (guards нужны JwtService везде).
 *
 * JwtModule.register({}) — провайдер JwtService; секреты и TTL задаются
 * TokenPairService на каждый sign/verify (не хардкод в модуле).
 *
 * Связи: контроллер ← use cases (B-027) ← порты: USERS_REPOSITORY и
 * TPU_SSO_PORT (реализация — TpuSsoAdapter, anti-corruption layer B-029).
 */
@Global()
@Module({
  imports: [
    ConfigModule,
    PassportModule.register({ defaultStrategy: "jwt" }),
    JwtModule.register({}),
    RepositoriesModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthQueryService,
    JwtStrategy,
    OptionalJwtAuthGuard,
    TokenPairService,
    RefreshTokenUseCase,
    LoginViaTpuUseCase,
    { provide: TPU_SSO_PORT, useClass: TpuSsoAdapter },
    LastActivityService,
  ],
  exports: [
    JwtModule,
    OptionalJwtAuthGuard,
    LastActivityService,
    TokenPairService,
  ],
})
export class AuthModule {}
