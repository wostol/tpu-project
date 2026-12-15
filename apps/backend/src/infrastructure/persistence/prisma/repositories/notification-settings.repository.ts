import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma.service";
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_CATEGORIES,
  type NotificationSettingRow,
  type NotificationSettingsRepositoryPort,
} from "../../../../application/ports/repositories/notification-settings.repository.port";

/**
 * PrismaNotificationSettingsRepository — реализация
 * NotificationSettingsRepositoryPort (аудит apps-user-site F4/F5).
 *
 * ensureAll: read-modify-create — отсутствующие строки досеиваются
 * значениями по умолчанию (email=true, push=false). createMany
 * пропускает гонки через ON CONFLICT DO NOTHING (skipDuplicates),
 * повторное чтение возвращает консистентный полный набор.
 *
 * Тип поля — PrismaService (не PrismaClientOrTx): saveAll пишет матрицу
 * одним $transaction, а он есть только у полного клиента (как в
 * teams.service); чтение транзакции не требует.
 */
@Injectable()
export class PrismaNotificationSettingsRepository
  implements NotificationSettingsRepositoryPort
{
  constructor(@Inject(PrismaService) private readonly db: PrismaService) {}

  private toRow(row: {
    channel: string;
    category: string;
    enabled: boolean;
  }): NotificationSettingRow {
    return {
      channel: row.channel as NotificationSettingRow["channel"],
      category: row.category as NotificationSettingRow["category"],
      enabled: row.enabled,
    };
  }

  async ensureAll(userId: string): Promise<NotificationSettingRow[]> {
    const existing = await this.db.notificationSetting.findMany({
      where: { userId },
      orderBy: [{ channel: "asc" }, { category: "asc" }],
    });

    const have = new Set(existing.map((r) => `${r.channel}:${r.category}`));
    const missing = [];
    for (const channel of NOTIFICATION_CHANNELS) {
      for (const category of NOTIFICATION_CATEGORIES) {
        if (!have.has(`${channel}:${r_category_placeholder}`)) {
          missing.push({
            userId,
            channel,
            category,
            // Дефолты из аудита F4: email включён, push выключен.
            enabled: channel === "email",
          });
        }
      }
    }

    if (missing.length > 0) {
      // skipDuplicates: параллельное чтение двух вкладок не падает на
      // UNIQUE(userId, channel, category) — победит первая вставка.
      await this.db.notificationSetting.createMany({
        data: missing,
        skipDuplicates: true,
      });
      return this.ensureAll(userId);
    }

    return existing.map(this.toRow);
  }

  async saveAll(
    userId: string,
    rows: NotificationSettingRow[],
  ): Promise<NotificationSettingRow[]> {
    await this.db.$transaction(
      rows.map((row) =>
        this.db.notificationSetting.upsert({
          where: {
            userId_channel_category: {
              userId,
              channel: row.channel,
              category: row.category,
            },
          },
          update: { enabled: row.enabled },
          create: {
            userId,
            channel: row.channel,
            category: row.category,
            enabled: row.enabled,
          },
        }),
      ),
    );
    return this.ensureAll(userId);
  }
}
