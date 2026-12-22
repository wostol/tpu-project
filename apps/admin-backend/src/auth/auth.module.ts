import { Module, Global } from '@nestjs/common'
import { JwtModule } from '@nestjs/jwt'
import { PassportModule } from '@nestjs/passport'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { AuthService } from './auth.service'
import { AuthController } from './auth.controller'
import { JwtStrategy } from './strategies/jwt.strategy'
import { TpuOauthService } from './tpu-oauth.service'
import { AdminEmailsModule } from '../admin-emails/admin-emails.module'

/**
 * AuthModule — @Global, чтобы JwtService и AuthService были доступны
 * в любом модуле без явного импорта.
 *
 * TpuOauthService — низкоуровневые вызовы к TPU OAuth2 / TPU API.
 *
 * AdminEmailsModule импортируется, чтобы AuthService мог внедрить
 * AdminEmailsService (проверка whitelist при tpuLogin).
 */
@Global()
@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('jwt.accessSecret'),
        signOptions: {
          expiresIn: configService.get<string>('jwt.accessTtl') as any,
        },
      }),
    }),
    AdminEmailsModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, TpuOauthService],
  exports: [AuthService, JwtModule, TpuOauthService],
})
export class AuthModule {}
