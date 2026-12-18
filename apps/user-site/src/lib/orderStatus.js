/**
 * Единый словарь статусов заказа (аудит магазина, шаг 7: «8 кодов БД →
 * 4 пользовательские вехи как сквозная сверка, чтобы модалка/корзина/
 * тост не расходились в словах»).
 *
 * Единственный источник правды для всех экранов: вкладка «Заказы»
 * (степпер + подписи), страница заказа, тосты корзины. Имена совпадают
 * со справочником OrderStatus из сида БД — расхождение слов видно сразу.
 */

/** Подписи 8 кодов справочника OrderStatus (БД) + исторический «cart». */
export const ORDER_STATUS_LABELS = {
  pending: "Ожидает подтверждения",
  processing: "В обработке",
  preparing: "Готовится",
  ready: "Готов к выдаче",
  picked_up: "Выдан",
  completed: "Завершён",
  cancelled: "Отменён",
  refunded: "Возврат оформлен",
};

/** Подпись по коду; «cart» — код старой БД (заказ до миграции). */
export const statusLabel = (code) => {
  if (code === "cart") return "Оформлен";
  return ORDER_STATUS_LABELS[code] ?? code ?? "—";
};

/**
 * 4 пользовательские вехи степпера (8 кодов БД → 4 вехи):
 * Оформлен → В обработке (processing + preparing) → Готов к выдаче → Получен.
 * cancelled/refunded — не вехи, а терминальные исходы (см. isTerminal).
 */
export const ORDER_MILESTONES = [
  { key: "created", label: "Оформлен", statuses: ["cart", "pending"] },
  {
    key: "processing",
    label: "В обработке",
    statuses: ["processing", "preparing"],
  },
  { key: "ready", label: "Готов к выдаче", statuses: ["ready"] },
  { key: "received", label: "Получен", statuses: ["picked_up", "completed"] },
];

/** Индекс текущей вехи для степпера; −1 — статус неизвестен. */
export const milestoneIndex = (code) =>
  ORDER_MILESTONES.findIndex((m) => m.statuses.includes(code));

/** Закрытые состояния (история заказов, а не «текущие»). */
export const isTerminalStatus = (code) =>
  ["picked_up", "completed", "cancelled", "refunded"].includes(code);

/** Отмена/возврат: терминальный исход с возвратом баллов — не ошибка. */
export const isCancelledStatus = (code) =>
  code === "cancelled" || code === "refunded";
