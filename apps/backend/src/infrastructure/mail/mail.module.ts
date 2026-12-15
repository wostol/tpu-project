import { Global, Module } from "@nestjs/common";
import { MailService } from "./mail.service";

/**
 * MailModule — почтовая инфраструктура (B-203, Этап Р4; D22).
 *
 * Global: MailService доступен в QueueModule (NotificationsProcessor) и
 * любом модуле без явного импорта — тот же паттерн, что RedisModule.
 *
 * Корпоративный SMTP ТПУ настраивается через SMTP_* в .env; пустой
 * SMTP_HOST → режим LOG (письма рендерятся и пишутся в лог, DoD Р4).
 */
@Global()
@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
