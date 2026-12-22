/**
 * Единый словарь статусов, ролей и справочных кодов для всего user-site.
 *
 * Слоп-аудит («дублирующий источник истины»): заказные статусы раньше
 * дублировались здесь и в lib/orderStatus.js. После перевода ЖЦ заказа
 * на 5 статусов (аудит бэкенда, вопрос 5) словарь заказов живёт ТОЛЬКО
 * в lib/orderStatus.js — здесь реэкспорт для существующих импортёров
 * (ProfilePage: FINISHED_ORDER_STATUSES) и ни одной собственной копии.
 *
 * Не-заказные словари (роли записи, членство в командах, масштаб
 * мероприятия, результаты матрицы начислений) расширяются только здесь;
 * компоненты не хардкодят строки статусов.
 */

/* ── Заказы: ЖЦ в 5 статусов — источник lib/orderStatus.js ──────────────
 * pending → preparing → ready → completed
 * pending | preparing | ready → cancelled (возврат баллов, D8;
 * студент — только из pending, вопрос 3 аудита)                          */

export {
  ORDER_STATUS_LABELS,
  ORDER_STATUS_CODES,
  statusLabel,
  statusTone,
  ORDER_MILESTONES,
  milestoneIndex,
  isTerminalStatus,
  isCancelledStatus,
  canCancelOrder,
} from "./orderStatus";

/** Закрытые заказы (история): завершённые и отменённые. */
export const FINISHED_ORDER_STATUSES = ["completed", "cancelled"];

/* ── Роли записи на мероприятие ───────────────────────────────────────── */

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

/* ── Статусы членства в команде (TeamMemberStatus) ─────────────────────── */

export const TEAM_MEMBER_STATUSES = {
  pending: { label: "Заявка на рассмотрении", tone: "steel" },
  approved: { label: "В составе", tone: "accent" },
  rejected: { label: "Заявка отклонена", tone: "danger" },
  left: { label: "Вышел из команды", tone: "muted" },
};

export const teamMemberStatusMeta = (status) =>
  TEAM_MEMBER_STATUSES[status] ?? { label: status, tone: "steel" };

/* ── Статусы регистрации на мероприятие (EventRegistration.status) ────────
 * Словарь для страницы «Мои мероприятия»: подпись — то, что видит студент
 * в статус-бейдже строки (точка + текст, никогда только цветом).
 * tone — имя статус-пары из tokens.css (success/danger/warning/steel). */

export const REGISTRATION_STATUSES = {
  registered: { label: "Вы записаны", tone: "steel" },
  attended: { label: "Участие подтверждено", tone: "success" },
  cancelled: { label: "Запись отменена", tone: "muted" },
};

export const registrationStatusMeta = (status) =>
  REGISTRATION_STATUSES[status] ?? { label: status, tone: "steel" };

/* ── Масштаб мероприятия (ScoringRule.tier, ТЗ табл. 19 / LR7) ───────────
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

/* Короткое слово масштаба для метастроки личной карточки («Университетский»,
 * «Топовый») — в афише полное имя, в строке «Моих мероприятий» — прилагательное,
 * чтобы мета не съедала ширину. Один источник на оба словаря — коды те же. */

export const EVENT_TIER_WORDS = {
  dorm: "Спортклубовый",
  inst: "Межинститутский",
  univ: "Университетский",
  top: "Топовый",
};

export const eventTierWord = (tier) => EVENT_TIER_WORDS[tier] ?? null;

/* ── Типы мероприятий (EventType.code — сид) ──────────────────────────────
 * Короткое прилагательное для метастроки личной карточки; полное имя
 * («Спортивное мероприятие») остаётся афише и подробностям. */

export const EVENT_TYPE_WORDS = {
  sport: "Спортивное",
  culture: "Культурное",
  volunteering: "Волонтёрство",
  study: "Учебно-научное",
};

export const eventTypeWord = (code) => EVENT_TYPE_WORDS[code] ?? null;

/* ── Результат в матрице начислений (ScoringRule.result) ────────────────── */

export const SCORING_RESULTS = {
  participation: { label: "Участие" },
  prize: { label: "Призёр" },
  winner: { label: "Победитель" },
};

export const scoringResultLabel = (result) =>
  (SCORING_RESULTS[result] ?? { label: result }).label;
