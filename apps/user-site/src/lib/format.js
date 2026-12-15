/**
 * Общие форматтеры user-site: даты, склонения, человекочитаемые номера.
 *
 * Раньше «через N дней» жило в OverviewTab, «ДД.MM.YYYY» — в OrdersTab,
 * склонение существительных копировалось в четырёх файлах. Один источник.
 *
 * Плюрализация «балл/балла/баллов» остаётся в lib/plural.js — там же,
 * где ей место (магазин, корзина, профиль используют уже её).
 */

/** Русская плюрализация: pluralizeRu(2, "день", "дня", "дней"). */
export const pluralizeRu = (n, one, few, many) => {
  const abs = Math.abs(n);
  const m10 = abs % 10;
  const m100 = abs % 100;
  if (m100 >= 11 && m100 <= 14) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
};

/** «14.12.2026» — табличные даты (лента операций, заказы). */
export const formatDateRu = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}.${mm}.${d.getFullYear()}`;
};

/** «15 мая, 15:00» (+ год, если не текущий) — дата мероприятия. */
export const formatEventDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const date = d.toLocaleString("ru-RU", { day: "numeric", month: "long" });
  const time = d.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const year = d.getFullYear();
  const nowYear = new Date().getFullYear();
  return year !== nowYear ? `${date} ${year}, ${time}` : `${date}, ${time}`;
};

/** «14.12.2026, 19:00». */
export const formatDateTimeRu = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const time = d.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${formatDateRu(iso)}, ${time}`;
};

const dayDiff = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((target - today) / 86400000);
};

/** «сегодня» / «завтра» / «через 3 дня» / «событие прошло». */
export const daysUntilText = (iso) => {
  const diff = dayDiff(iso);
  if (diff === null) return "";
  if (diff < 0) return "событие прошло";
  if (diff === 0) return "сегодня";
  if (diff === 1) return "завтра";
  return `через ${diff} ${pluralizeRu(diff, "день", "дня", "дней")}`;
};

/**
 * Человекочитаемый номер заказа: бэкенд отдаёт number вида «TPU-2026-014».
 * Фолбэк на id — только когда поля number нет (старые заказы до Э5).
 */
export const orderNumberText = (order) =>
  order?.number || `№${order?.id ?? ""}`;
