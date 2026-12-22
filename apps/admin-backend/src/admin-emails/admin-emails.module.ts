import { Module } from '@nestjs/common'
import { AdminEmailsController } from './admin-emails.controller'
import { AdminEmailsService } from './admin-emails.service'

/**
 * AdminEmailsModule — whitelist email-адресов админов.
 *
 * PrismaModule — @Global, поэтому PrismaService доступен без явного импорта.
 * AdminEmailsService экспортируется, чтобы AuthService мог его внедрить
 * (AuthModule импортирует AdminEmailsModule).
 */
@Module({
  controllers: [AdminEmailsController],
  providers: [AdminEmailsService],
  exports: [AdminEmailsService],
})
export class AdminEmailsModule {}
