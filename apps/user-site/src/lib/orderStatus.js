/**
 * Единый словарь статусов заказа — 5 статусов новой БД.
 *
 * Правится в связке с бэкендом (аудит, вопрос 5: миграция
 * simplify_order_statuses, 8 кодов → 5). Справочник OrderStatus
 * (apps/backend/prisma/seed.ts):
 *
 *   pending «Оформлен» → preparing «Готовится» → ready «Готов к выдаче»
 *   → completed «Получен»
 *   pending | preparing | ready → cancelled «Отменён» (терминальный)
 *
 * Старых кодов (cart / processing / picked_up / refunded) больше не
 * существует ни в БД, ни на фронте — миграция перепривязала их данные.
 *
 * C7 (аудит бэкенда): рядом с кодом API отдаёт человекочитаемое
 * statusName. statusLabel() принимает и объект заказа, и голый код:
 * приоритет — у statusName из ответа, локальный словарь — запасной
 * (подписи совпадают со сидом слово в слово, расхождение видно сразу).
 *
 * Единственный источник правды для всех экранов: вкладка «Заказы»
 * (степпер + подписи), страница заказа, история. Компоненты не
 * хардкодят строки статусов.
 */

/** Подписи 5 кодов справочника OrderStatus (БД, prisma/seed.ts). */
export const ORDER_STATUS_LABELS = {
  pending: "Оформлен",
  preparing: "Готовится",
  ready: "Готов к выдаче",
  completed: "Получен",
  cancelled: "Отменён",
};

/** Все 5 кодов — для валидации и фильтров. */
export const ORDER_STATUS_CODES = Object.keys(ORDER_STATUS_LABELS);

/**
 * Подпись статуса: принимает объект заказа (берёт statusName из API, C7)
 * или голый код. Неизвестный код показывается как есть — справочник БД
 * может опередить фронт, «—» только когда данных нет совсем.
 */
export const statusLabel = (source) => {
  if (source && typeof source === "object") {
    return (
      source.statusName ||
      ORDER_STATUS_LABELS[source.status] ||
      source.status ||
      "—"
    );
  }
  return ORDER_STATUS_LABELS[source] ?? source ?? "—";
};

/** Тон бейджа статуса (палитра личного кабинета: steel/accent/muted/danger). */
export const statusTone = (code) =>
  ({
    pending: "steel",
    preparing: "steel",
    ready: "accent",
    completed: "muted",
    cancelled: "danger",
  })[code] ?? "steel";

/**
 * 4 вехи степпера — теперь 1:1 со статусами ЖЦ (после упрощения 8 → 5
 * «схлопывать» коды в вехи больше не нужно): Оформлен → Готовится →
 * Готов к выдаче → Получен. Пятый статус, cancelled, — терминальный
 * исход, а не веха (см. isCancelledStatus).
 */
export const ORDER_MILESTONES = [
  { key: "pending", label: "Оформлен", statuses: ["pending"] },
  { key: "preparing", label: "Готовится", statuses: ["preparing"] },
  { key: "ready", label: "Готов к выдаче", statuses: ["ready"] },
  { key: "completed", label: "Получен", statuses: ["completed"] },
];

/** Индекс текущей вехи для степпера; −1 — отменён или статус неизвестен. */
export const milestoneIndex = (code) =>
  ORDER_MILESTONES.findIndex((m) => m.statuses.includes(code));

/** Закрытые состояния (история заказов, а не «текущие»). */
export const isTerminalStatus = (code) =>
  code === "completed" || code === "cancelled";

/** Отменённый заказ: терминальный исход с возвратом баллов — не ошибка. */
export const isCancelledStatus = (code) => code === "cancelled";

/**
 * Студент отменяет только из pending (вопрос 3 аудита: после
 * подтверждения отмена — привилегия администратора, бэкенд это
 * проверяет). Причина обязательна (D8) — без неё бэкенд ответит 400.
 */
export const canCancelOrder = (code) => code === "pending";
