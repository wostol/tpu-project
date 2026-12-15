/**
 * DI-токены портов + реэкспорт типов портов (B-025/B-029).
 *
 * Use cases и обработчики внедряют порты по токенам; инфраструктура
 * привязывает реализации в RepositoriesModule. Это Dependency Inversion:
 * application зависит от абстракций.
 */
export const USERS_REPOSITORY = "USERS_REPOSITORY";
export const EVENTS_REPOSITORY = "EVENTS_REPOSITORY";
export const ORDERS_REPOSITORY = "ORDERS_REPOSITORY";
export const SHOP_ITEMS_REPOSITORY = "SHOP_ITEMS_REPOSITORY";
export const LEVELS_REPOSITORY = "LEVELS_REPOSITORY";
export const POINTS_HISTORY_REPOSITORY = "POINTS_HISTORY_REPOSITORY";
export const NOTIFICATIONS_REPOSITORY = "NOTIFICATIONS_REPOSITORY";
// Аудит apps-user-site (F4/F5): настройки уведомлений — в БД.
export const NOTIFICATION_SETTINGS_REPOSITORY =
  "NOTIFICATION_SETTINGS_REPOSITORY";
export const SCORING_RULES_REPOSITORY = "SCORING_RULES_REPOSITORY";
export const AUDIT_LOG_REPOSITORY = "AUDIT_LOG_REPOSITORY";
export const ACHIEVEMENTS_REPOSITORY = "ACHIEVEMENTS_REPOSITORY";

// Реэкспорт типов портов — один import для токена и типа.
export type {
  UsersRepositoryPort,
  UserPointsChange,
  CreateUserData,
  SsoProfileUpdate,
  UserProfile,
} from "./repositories/users.repository.port";
export type {
  EventsRepositoryPort,
  EventRow,
  RegistrationRow,
  MarkAttendanceData,
  RegisterData,
} from "./repositories/events.repository.port";
export type {
  OrdersRepositoryPort,
  OrderRow,
  OrderItemRow,
  OrderTimelineRow,
  CreateOrderInput,
  StatusChangeMeta,
} from "./repositories/orders.repository.port";
export type {
  ShopItemsRepositoryPort,
  ShopItemRow,
  ShopItemVariantRow,
  CreateShopItemData,
  UpdateShopItemData,
  VariantReservation,
  VariantWithContext,
} from "./repositories/shop-items.repository.port";
export type {
  LevelsRepositoryPort,
  CreateLevelData,
  UpdateLevelData,
  LevelHistoryRow,
  AwardedPrizeRow,
} from "./repositories/levels.repository.port";
export type {
  PointsHistoryRepositoryPort,
  PointsHistoryEntry,
  PointsHistoryRow,
} from "./repositories/points-history.repository.port";
export type {
  NotificationsRepositoryPort,
  CreateNotificationData,
} from "./repositories/notifications.repository.port";
export type {
  NotificationSettingsRepositoryPort,
  NotificationSettingRow,
  NotificationChannel,
  NotificationCategory,
} from "./repositories/notification-settings.repository.port";
// Справочники каналов/категорий нужны DTO-валидации контроллера (F4/F5):
// @IsIn отсекает посторонние значения с 400 до сервиса.
export {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_CATEGORIES,
} from "./repositories/notification-settings.repository.port";
export type {
  ScoringRulesRepositoryPort,
  UpsertScoringRuleData,
} from "./repositories/scoring-rules.repository.port";
export type {
  AuditLogRepositoryPort,
  CreateAuditEntry,
} from "./repositories/audit-log.repository.port";
export type {
  AchievementsRepositoryPort,
  AchievementRow,
  AwardedAchievementRow,
  AchievementView,
} from "./repositories/achievements.repository.port";
