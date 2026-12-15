/**
 * NotificationSettingsRepositoryPort — порт репозитория настроек
 * уведомлений (аудит apps-user-site F4/F5: настройки живут в БД,
 * а не в localStorage фронта).
 *
 * Домен: канал × категория — конечные справочники в коде
 * (email | push) × (points | levels | orders | events), всего 8 строк
 * на пользователя. Репозиторий гарантирует полный набор: отсутствующие
 * строки создаются со значениями по умолчанию (email=true, push=false)
 * при первом чтении — существующие пользователи не требуют миграции.
 */

export const NOTIFICATION_CHANNELS = ["email", "push"] as const;
export const NOTIFICATION_CATEGORIES = [
  "points",
  "levels",
  "orders",
  "events",
] as const;

export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export interface NotificationSettingRow {
  channel: NotificationChannel;
  category: NotificationCategory;
  enabled: boolean;
}

export interface NotificationSettingsRepositoryPort {
  /**
   * Полный набор настроек пользователя (8 строк). Отсутствующие строки
   * создаются со значениями по умолчанию — идемпотентно.
   */
  ensureAll(userId: string): Promise<NotificationSettingRow[]>;

  /**
   * Полная замена набора (upsert по паре канал+категория).
   * Посторонние каналы/категории отсекаются DTO-валидацией контроллера
   * (400 до сервиса); дубликаты пар отклоняет сервис.
   */
  saveAll(
    userId: string,
    rows: NotificationSettingRow[],
  ): Promise<NotificationSettingRow[]>;
}
