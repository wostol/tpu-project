/**
 * Единый словарь статусов, ролей и справочных кодов для всего user-site.
 *
 * Slop-аудит (эвристика «дублирующий источник истины»): подписи статусов
 * заказа дублировались в OrdersTab, OrderDetailPage и CartPage, роли —
 * в OverviewTab и MyEvents. Теперь один источник: подписи совпадают с
 * сидом бэкенда (prisma/seed.ts, ORDER_STATUSES / справочники), а тон —
 * производное от смысла (ожидание steel, готово accent, закрыт серый,
 * отмена/возврат danger).
 *
 * Расширять только здесь; компоненты не хардкодят строки статусов.
 */

/* ── Заказы: state machine Э5/К4 ──────────────────────────────────────────
 * pending → processing → preparing → ready → picked_up → completed
 * pending → cancelled (владелец, возврат баллов, D8)
 * processing/preparing/ready → refunded (админ, D20)                        */

export const ORDER_STATUS_STEPS = [
  "pending",
  "processing",
  "preparing",
  "ready",
  "picked_up",
  "completed",
];

export const ORDER_STATUSES = {
  pending: { label: "Ожидает подтверждения", tone: "steel" },
  processing: { label: "В обработке", tone: "steel" },
  preparing: { label: "Готовится", tone: "steel" },
  ready: { label: "Готов к выдаче", tone: "accent" },
  picked_up: { label: "Выдан", tone: "muted" },
  completed: { label: "Завершён", tone: "muted" },
  cancelled: { label: "Отменён", tone: "danger" },
  refunded: { label: "Возврат оформлен", tone: "danger" },
};

/** Заказ закрыт (история), не «текущий». */
export const FINISHED_ORDER_STATUSES = [
  "picked_up",
  "completed",
  "cancelled",
  "refunded",
];

export const orderStatusMeta = (status) =>
  ORDER_STATUSES[status] ?? { label: status, tone: "steel" };

/** Индекс ступени степпера; отменённые/возврат — вне лестницы. */
export const orderStepIndex = (status) =>
  ORDER_STATUS_STEPS.indexOf(status);

/** Отменить можно только из pending (владелец; D8 — возврат баллов). */
export const canCancelOrder = (status) => status === "pending";

/* ── Роли записи на мероприятие ─────────────────────────────────────────── */

export const REGISTRATION_ROLES = {
  participant: { label: "Участник" },
  fan: { label: "Болельщик" },
};

/** «Участник · капитан» / «Болельщик» — капитанство это факт команды,
 * а не отдельная роль (Team.captainId), показываем чипом рядом. */
export const registrationRoleLabel = (role, isCaptain) => {
  const base = (REGISTRATION_ROLES[role] ?? { label: role }).label;
  return isCaptain ? `${base} · капитан` : base;
};

/* ── Статусы членства в команде (TeamMemberStatus) ──────────────────────── */

export const TEAM_MEMBER_STATUSES = {
  pending: { label: "Заявка на рассмотрении", tone: "steel" },
  approved: { label: "В составе", tone: "accent" },
  rejected: { label: "Заявка отклонена", tone: "danger" },
  left: { label: "Вышел из команды", tone: "muted" },
};

export const teamMemberStatusMeta = (status) =>
  TEAM_MEMBER_STATUSES[status] ?? { label: status, tone: "steel" };

/* ── Масштаб мероприятия (ScoringRule.tier, ТЗ табл. 19 / LR7) ────────────
 * Коды приходят из БД; подписи — презентационный слой публичных правил.
 * Канон значений: матрица начислений сидируется в prisma/seed.ts.         */

export const EVENT_TIERS = {
  dorm: { label: "События спортклуба" },
  inst: { label: "Турниры между институтами" },
  univ: { label: "Университетские события" },
  top: { label: "Топ-мероприятия сезона" },
};

export const eventTierLabel = (tier) =>
  (EVENT_TIERS[tier] ?? { label: tier }).label;

/* ── Результат в матрице начислений (ScoringRule.result) ────────────────── */

export const SCORING_RESULTS = {
  participation: { label: "Участие" },
  prize: { label: "Призёр" },
  winner: { label: "Победитель" },
};

export const scoringResultLabel = (result) =>
  (SCORING_RESULTS[result] ?? { label: result }).label;
