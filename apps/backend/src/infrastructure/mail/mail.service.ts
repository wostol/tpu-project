import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import nodemailer, { type Transporter } from "nodemailer";
import { PrismaService } from "../persistence/prisma/prisma.service";
import {
  renderOrderEmail,
  type OrderEmailData,
  type OrderEmailTemplateId,
  type RenderedEmail,
} from "./email-templates";

/**
 * MailService — реальная отправка писем (B-203, D22: корпоративный SMTP ТПУ
 * с СЕРВИСНОГО аккаунта; пароль только в .env).
 *
 * Два режима:
 *   • SMTP (SMTP_HOST задан) — nodemailer-транспорт корпоративного сервера.
 *     Порт 587 → STARTTLS (secure=false), 465 → TLS (secure=true).
 *   • LOG (SMTP_HOST пуст; дев-среда по умолчанию) — письмо РЕНДЕРИТСЯ
 *     ПОЛНОСТЬЮ по шаблону и пишется в лог бэкенда: DoD Р4 «в разработке —
 *     в лог или тестовый SMTP». Лог легко показать на защите ВКР.
 *
 * Очередь (I-002): вызывается из NotificationsProcessor — ретраи BullMQ
 * (attempts: 3, backoff 2^n) при недоступности сервера. Синхронный вызов
 * (без Redis, dev) — тоже безопасен: ошибка изолируется процессором.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  /** true — настроен реальный SMTP (для /api/metrics и логов старта). */
  get smtpEnabled(): boolean {
    return Boolean(this.config.get<string>("smtp.host"));
  }

  private getTransport(): Transporter | null {
    if (!this.smtpEnabled) return null;
    if (!this.transporter) {
      this.transporter = nodemailer.createTransport({
        host: this.config.get<string>("smtp.host"),
        port: this.config.get<number>("smtp.port") ?? 587,
        secure: this.config.get<boolean>("smtp.secure") ?? false,
        auth: {
          user: this.config.get<string>("smtp.user"),
          pass: this.config.get<string>("smtp.pass"),
        },
      });
    }
    return this.transporter;
  }

  /**
   * Отправка письма по шаблону заказа: грузит свежие данные (пользователь,
   * заказ, позиции с размерами, точка выдачи) в момент отправки — данные
   * в джобе очереди не протухают.
   */
  async sendOrderEmail(
    userId: string,
    template: OrderEmailTemplateId,
    orderId: number,
  ): Promise<{ to: string; subject: string; transport: "smtp" | "log" }> {
    const data = await this.loadOrderEmailData(userId, orderId);
    const rendered = renderOrderEmail(template, data);
    const to = data.userEmail;
    await this.send(to, rendered);
    return {
      to,
      subject: rendered.subject,
      transport: this.smtpEnabled ? "smtp" : "log",
    };
  }

  /** Транспортный уровень: SMTP или лог (dev, DoD Р4). */
  async send(to: string, email: RenderedEmail): Promise<void> {
    const from = `"${this.config.get<string>("smtp.fromName") ?? "Спортклуб ТПУ"}" <${this.config.get<string>("smtp.from") ?? "sportclub@tpu.ru"}>`;

    if (!this.smtpEnabled) {
      // DEV (DoD Р4): письмо полностью отрендерено — пишем в лог.
      this.logger.log(
        `[mail:log] → ${to}\n  Тема: ${email.subject}\n${email.text
          .split("\n")
          .map((l) => `  | ${l}`)
          .join("\n")}`,
      );
      return;
    }

    const transporter = this.getTransport()!;
    await transporter.sendMail({
      from,
      to,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });
    this.logger.log(`[mail:smtp] → ${to}: «${email.subject}» отправлено`);
  }

  /** Данные для шаблона: пользователь + заказ + точка выдачи. */
  private async loadOrderEmailData(
    userId: string,
    orderId: number,
  ): Promise<OrderEmailData & { userEmail: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        email: true,
        firstName: true,
        lastName: true,
        username: true,
      },
    });
    if (!user)
      throw new Error(
        `Пользователь ${userId} не найден — письмо не отправлено`,
      );

    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: true,
        pickupPoint: true,
      },
    });
    if (!order || order.userId !== userId) {
      throw new Error(
        `Заказ ${orderId} не найден у пользователя — письмо не отправлено`,
      );
    }

    return {
      userEmail: user.email,
      userName:
        [user.lastName, user.firstName].filter(Boolean).join(" ") ||
        user.username ||
        "Участник",
      orderNumber: order.number ?? String(order.id),
      totalPoints: order.totalPoints,
      items: order.items.map((i) => ({
        name: i.name,
        sizeLabel: i.sizeLabel,
        quantity: i.quantity,
        points: i.linePoints,
      })),
      pickupPoint: order.pickupPoint
        ? {
            name: order.pickupPoint.name,
            address: order.pickupPoint.address,
            hours: order.pickupPoint.hours,
            contact: order.pickupPoint.contact,
            responsible: order.pickupPoint.responsible,
          }
        : null,
      // Вопрос 2 аудита: код получения — из свежей строки заказа в момент
      // отправки (не протухает, не ходит по очереди).
      pickupCode: order.pickupCode,
    };
  }
}
