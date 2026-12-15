import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import {
  NOTIFICATION_SETTINGS_REPOSITORY,
  type NotificationSettingsRepositoryPort,
  type NotificationSettingRow,
} from "../../application/ports/repository-tokens";

/**
 * NotificationSettingsService — настройки уведомлений пользователя
 * (аудит apps-user-site F4/F5, UX-спека профиля §6.3: «должны жить
 * в БД, а не в localStorage»).
 *
 * Контракт: полный набор канал×категория (email|push × points|levels|
 * orders|events — 8 строк на пользователя). GET идемпотентно досеивает
 * отсутствующие строки дефолтами (email=true, push=false) — существующие
 * пользователи не требуют миграции данных; PUT — upsert присланных
 * строк, ответ в обоих случаях — весь набор после операции.
 *
 * B-204: быстрый отказ на уровне кода — посторонние канал/категория
 * отсекаются DTO-валидацией (400), дубликаты пар отклоняются здесь;
 * БД остаётся последней линией обороны (UNIQUE(userId, channel, category)).
 */
@Injectable()
export class NotificationSettingsService {
  constructor(
    @Inject(NOTIFICATION_SETTINGS_REPOSITORY)
    private readonly notificationSettings: NotificationSettingsRepositoryPort,
  ) {}

  /** Полный набор настроек (8 строк); первое чтение досеивает дефолты. */
  async getAll(userId: string) {
    const settings = await this.notificationSettings.ensureAll(userId);
    return { settings };
  }

  /** Upsert присланных строк; дубликаты пар — 400 (неоднозначный ввод). */
  async saveAll(userId: string, input: NotificationSettingRow[]) {
    const seen = new Set<string>();
    for (const row of input) {
      const key = `${row.channel}:${row.category}`;
      if (seen.has(key)) {
        throw new BadRequestException(
          `Дубликат пары канал+категория: ${row.channel}/${row.category}`,
        );
      }
      seen.add(key);
    }
    const settings = await this.notificationSettings.saveAll(userId, input);
    return { settings };
  }
}
