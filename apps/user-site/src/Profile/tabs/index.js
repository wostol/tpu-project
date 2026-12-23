// Экспорт компонентов вкладок личного кабинета.
// Вкладки: Обзор / Баллы / Достижения (с лестницей уровней) / Команды /
// Заказы / Уведомления (центр уведомлений, аудит профиля P0) / Настройки.
// Стили разнесены по файлам вкладок (OverviewTab.module.css и т.д.),
// общие примитивы — в common.module.css (подключены через composes).
export { default as OverviewTab } from "./OverviewTab";
export { default as PointsTab } from "./PointsTab";
export { default as AchievementsTab } from "./AchievementsTab";
export { default as TeamsTab } from "./TeamsTab";
export { default as OrdersTab } from "./OrdersTab";
export { default as NotificationsTab } from "./NotificationsTab";
export { default as SettingsTab } from "./SettingsTab";
// Лестница уровней «Путь сибирского льва» — рендерится внутри вкладки
// «Достижения», но экспортирована и отдельно (можно вернуть в шапку).
export { default as LevelLadder } from "./LevelLadder";
// История операций — переиспользуется вкладкой «Баллы».
export { default as PointsHistory } from "./PointsHistory";
