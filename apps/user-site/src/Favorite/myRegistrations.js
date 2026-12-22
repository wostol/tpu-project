/**
 * myRegistrations — слой данных страницы «Мои мероприятия».
 *
 * Источник списка — РЕГИСТРАЦИИ текущего пользователя (EventRegistration
 * с вложенным Event), а не каталог афиши. «Мои мероприятия» — личный раздел
 * управления обязательствами и история участия; афиша («Мероприятия»)
 * продаёт участие — здесь его НЕ рендерим и новости сюда не тащим (D1).
 *
 * ─────────────────────────────────────────────────────────────────────────
 *  КОНТРАКТ ДАННЫХ (гэпы Г-1…Г-4 ЗАКРЫТЫ БЭКЕНДОМ этой ветки)
 * ─────────────────────────────────────────────────────────────────────────
 *  Используются ТОЛЬКО существующие эндпоинты (новых не выдумано):
 *    GET  /events/my     — события с ОДНОЙ строкой регистрации на событие:
 *                          активная (registered|attended), иначе последняя
 *                          cancelled (Г-1, закрыт) + myTeam + season (Г-4);
 *    GET  /teams/my      — команды пользователя/капитана (+approvedCount,
 *                          pendingCount, captainId, myMembership, eventId);
 *    GET  /events/:id    — публичная деталь события (только для событий,
 *                          где есть заявка в команду, но НЕТ регистрации —
 *                          карточка «Заявка на рассмотрении»);
 *    POST /events/:id/register          — (повторная) запись;
 *    DELETE /events/:id/unregister   — отписка с необязательным телом
 *                          { cancelReason? } (Г-3, закрыт);
 *    DELETE /teams/:id/leave           — отзыв заявки / выход из команды.
 *
 *  ГЭПЫ Г-1…Г-4 ЗАКРЫТЫ БЭКЕНДОМ (events-query.service / репозиторий /
 *  semester.ts); fetchMyRegistrations().gaps — отчёт о факте (все false).
 *  UI по-прежнему деградирует честно, если поля нет (старый деплой/кеш):
 *    Г-1 (закрыт) /events/my отдаёт по событию ОДНУ строку: активную
 *         (registered|attended), иначе ПОСЛЕДНЮЮ cancelled (+ cancelledAt,
 *         cancelReason в userRegistration) — «Отменённые записи»,
 *         «Записаться снова» и прошлое «Вы отменили» живые;
 *    Г-2 (закрыт) userRegistration несёт result|pointsAwarded|
 *         hasNomination|isInUniversityTeam — «квитанция достижения»
 *         (результат, «+65 баллов», бонус-чипы) заполняется;
 *    Г-3 (закрыт) DELETE /unregister принимает необязательное тело
 *         { cancelReason? } — быстрые причины сохраняются в истории;
 *    Г-4 (закрыт) в ответе есть season { code, label } — seasonKey
 *         берётся из season.code (правило shared/semester.ts: осень
 *         1.09–31.01, весна 1.02–31.08); trophySeasons.js — резервное
 *         зеркало на случай отсутствия поля.
 *
 *  Нормализатор читает поля терпимо: если старый бэкенд не отдаст их,
 *  карточки молча теряют «квитанции», но не ломаются.
 */

import { apiRequest } from "../auth/apiClient";
import { error as logError } from "../lib/logger";
import { seasonOfDate } from "../Profile/tabs/trophySeasons";

/** Grace-период «Итоги подводятся» → «Присутствие не отмечено» (§4, дефолт 6). */
export const GRACE_DAYS = 7;

/** События со статусом регистрации registered|attended — «активная строка». */
const ACTIVE_REG_STATUSES = ["registered", "attended"];

const ts = (v) => {
  const n = v == null ? NaN : new Date(v).getTime();
  return Number.isNaN(n) ? null : n;
};

/* ── Время события ─────────────────────────────────────────────────────── */

/** «3 часа» / «2 ч. 30 мин.» → миллисекунды. */
const parseDurationMs = (duration) => {
  if (typeof duration !== "string") return null;
  const hours = /(\d+(?:[.,]\d+)?)\s*(?:ч|час)/i.exec(duration);
  const mins = /(\d+)\s*(?:мин|min)/i.exec(duration);
  if (!hours && !mins) return null;
  const h = hours ? parseFloat(hours[1].replace(",", ".")) : 0;
  const m = mins ? Number(mins[1]) : 0;
  return (h * 60 + m) * 60_000;
};

/** Конец события: endDate ?? start + duration ?? start (ТЗ §4). */
export const eventEndsAt = (event) => {
  const start = ts(event?.startDate);
  if (start == null) return null;
  const end = ts(event?.endDate);
  if (end != null) return end;
  const dur = parseDurationMs(event?.duration);
  return dur ? start + dur : start;
};

export const eventStartsAt = (event) => ts(event?.startDate);

/** Событие завершилось: статус completed ИЛИ конец в прошлом. */
export const eventIsFinished = (event, now = Date.now()) => {
  if (!event) return false;
  if (event.status === "completed") return true;
  const end = eventEndsAt(event);
  return end != null && end < now;
};

/** Идёт прямо сейчас: старт ≤ now ≤ конца. */
export const eventIsOngoing = (event, now = Date.now()) => {
  if (!event) return false;
  const start = eventStartsAt(event);
  const end = eventEndsAt(event);
  return start != null && end != null && start <= now && now <= end;
};

/* ── Нормализация одной строки API → карточка ──────────────────────────── */

/**
 * card — view-model одной карточки (ТЗ §3). Поля «на будущее» (result,
 * pointsAwarded, …) читаются из userRegistration, если сервер пришлёт.
 */
const toCard = (rawEvent, teamInfo, rawTeam) => {
  const reg = rawEvent.userRegistration ?? null;
  const hasReg = Boolean(reg || rawEvent.registration);
  const event = {
    id: rawEvent.id,
    title: rawEvent.title,
    coverUrl: rawEvent.coverUrl ?? null,
    sport: rawEvent.sport ?? null,
    status: rawEvent.status,
    startDate: rawEvent.startDate,
    endDate: rawEvent.endDate ?? null,
    duration: rawEvent.duration ?? null,
    registrationDeadline: rawEvent.registrationDeadline ?? null,
    location: rawEvent.location,
    address: rawEvent.address ?? null,
    tier: rawEvent.tier ?? null,
    level: rawEvent.level ?? null,
    eventType: rawEvent.eventType ?? null,
    participantPoints: rawEvent.participantPoints ?? 0,
    fanPoints: rawEvent.fanPoints ?? 0,
    maxParticipants: rawEvent.maxParticipants ?? null,
    maxTeams: rawEvent.teamConfig?.maxTeams ?? null,
    contactEmail: rawEvent.contactEmail ?? null,
    contactPhone: rawEvent.contactPhone ?? null,
    teamConfig: rawEvent.teamConfig ?? null,
  };

  const registration =
    reg || rawEvent.registration
      ? {
          // Полная строка из /events/my (Г-1/Г-2 закрыты): id, role,
          // status, isCaptain, registeredAt + result, pointsAwarded,
          // hasNomination, isInUniversityTeam, cancelledAt, cancelReason.
          // Читаем терпимо: на старом бэкенде полей просто нет.
          id: reg?.id ?? rawEvent.registration?.id ?? null,
          status: reg?.status ?? rawEvent.registration?.status ?? "registered",
          registrationType:
            reg?.role ??
            rawEvent.registrationType ??
            rawEvent.registration?.registrationType ??
            "participant",
          isCaptain: Boolean(
            reg?.isCaptain ?? rawEvent.registration?.isCaptain ?? false,
          ),
          result: reg?.result ?? rawEvent.registration?.result ?? null,
          pointsAwarded:
            reg?.pointsAwarded ?? rawEvent.registration?.pointsAwarded ?? null,
          hasNomination: Boolean(
            reg?.hasNomination ?? rawEvent.registration?.hasNomination ?? false,
          ),
          isInUniversityTeam: Boolean(
            reg?.isInUniversityTeam ??
            rawEvent.registration?.isInUniversityTeam ??
            false,
          ),
          registeredAt:
            reg?.registeredAt ??
            rawEvent.registration?.registeredAt ??
            rawEvent.registeredAt ??
            null,
          cancelledAt:
            reg?.cancelledAt ?? rawEvent.registration?.cancelledAt ?? null,
          cancelReason:
            reg?.cancelReason ?? rawEvent.registration?.cancelReason ?? null,
        }
      : null;

  // Команда: myTeam из /events/my (id/name/status/isCaptain) скрещиваем
  // с /teams/my (счётчики, captainId, myMembership).
  const tm = rawTeam ?? null;
  const cfg = event.teamConfig;
  const team =
    teamInfo || tm
      ? {
          id: teamInfo?.id ?? tm?.id ?? null,
          name: teamInfo?.name ?? tm?.name ?? null,
          myMembershipStatus:
            teamInfo?.status ?? tm?.myMembership?.status ?? null,
          isUserCaptain: Boolean(
            teamInfo?.isCaptain ?? tm?.myMembership?.isCaptain,
          ),
          captainId: tm?.captainId ?? null,
          approvedCount: tm?.approvedCount ?? null,
          pendingCount: tm?.pendingCount ?? null,
          effectiveMin: cfg?.minSize ?? event.sport?.teamMinSize ?? null,
          effectiveMax: cfg?.maxSize ?? event.sport?.teamMaxSize ?? null,
        }
      : null;

  return {
    key: `e${event.id}`,
    eventId: event.id,
    event,
    registration,
    team,
    // Производные (§3): displayState/tab пересчитываются на рендере —
    // время течёт («Идёт сейчас», grace-период), хранить их в данных нельзя.
    // Г-4 (закрыт): сезон приходит в ответе; зеркало — резерв.
    seasonKey:
      rawEvent.season?.code ?? seasonOfDate(event.startDate)?.key ?? null,
  };
};

/* ── Девять состояний (ТЗ §4) ──────────────────────────────────────────── */

export const CARD_STATES = {
  REGISTERED: "registered", // Вы записаны, старт в будущем
  ONGOING: "ongoing", // Идёт сейчас
  TEAM_PENDING: "team_pending", // Заявка в команду на рассмотрении
  EVENT_CANCELLED: "event_cancelled", // Отменено организатором
  USER_CANCELLED_FUTURE: "user_cancelled_future", // Вы отменили, событие впереди
  RESULTS_PENDING: "results_pending", // Итоги подводятся (прошло, grace ≤ 7 дней)
  ATTENDANCE_MISSING: "attendance_missing", // Присутствие не отмечено (> 7 дней)
  ATTENDED: "attended", // Участие подтверждено
  USER_CANCELLED_PAST: "user_cancelled_past", // Вы отменили, событие прошло
};

/**
 * Таблица §4 «условие → состояние». Чистая функция от (card, now) —
 * вызывается на каждом рендере: «Идёт сейчас» и смена вкладки происходят
 * со временем, а не по таймеру данных.
 */
export const computeDisplayState = (card, now = Date.now()) => {
  const { event, registration, team } = card;

  // Заявка в команду: активной регистрации нет (событие не было записью).
  if (
    !registration &&
    team?.myMembershipStatus === "pending" &&
    !eventIsFinished(event, now)
  ) {
    return CARD_STATES.TEAM_PENDING;
  }

  // Отменено организатором — вверху «Активных» с alert (дата не прошла).
  if (event.status === "cancelled" && !eventIsFinished(event, now)) {
    return CARD_STATES.EVENT_CANCELLED;
  }

  if (!registration) {
    // Без регистрации сюда попадает только заявка в команду;
    // defensible-ветка на случай неожиданной строки.
    return team?.myMembershipStatus === "pending"
      ? CARD_STATES.TEAM_PENDING
      : CARD_STATES.RESULTS_PENDING;
  }

  const finished = eventIsFinished(event, now);

  switch (registration.status) {
    case "registered": {
      if (finished) {
        const end = eventEndsAt(event) ?? ts(event.startDate);
        const daysSince = end ? Math.floor((now - end) / 86_400_000) : 0;
        return daysSince > GRACE_DAYS
          ? CARD_STATES.ATTENDANCE_MISSING // то же, > 7 дней
          : CARD_STATES.RESULTS_PENDING; // прошло, рег. есть, ≤ 7 дней
      }
      return eventIsOngoing(event, now)
        ? CARD_STATES.ONGOING
        : CARD_STATES.REGISTERED;
    }
    case "attended":
      return CARD_STATES.ATTENDED;
    case "cancelled":
      return finished
        ? CARD_STATES.USER_CANCELLED_PAST
        : CARD_STATES.USER_CANCELLED_FUTURE;
    default:
      return CARD_STATES.RESULTS_PENDING;
  }
};

/** Вкладка состояния (§4). */
export const stateToTab = (state) => {
  switch (state) {
    case CARD_STATES.RESULTS_PENDING:
    case CARD_STATES.ATTENDANCE_MISSING:
    case CARD_STATES.ATTENDED:
    case CARD_STATES.USER_CANCELLED_PAST:
      return "past";
    default:
      return "active";
  }
};

/** Полный вывод производных для карточки. */
export const deriveCard = (card, now = Date.now()) => {
  const state = computeDisplayState(card, now);
  const { event, registration, team } = card;
  const start = eventStartsAt(event);

  // Отписка: reg=registered И event=published И now<start (§7).
  // Капитан: флаг в регистрации (B-015) либо captain-факт myTeam.
  // team.captainId — ЧУЖОЙ UUID капитана, себя по нему не опознать.
  const isCaptain = Boolean(registration?.isCaptain || team?.isUserCaptain);
  const canCancel =
    registration?.status === "registered" &&
    event.status === "published" &&
    start != null &&
    now < start;

  // Повторная запись (§7): отмена + приём открыт + событие опубликовано.
  // «Есть места» (maxParticipants) в /events/my не проверяется (счётчики
  // в списке не отдаются) — проверка на месте в момент клика.
  const canReRegister =
    registration?.status === "cancelled" &&
    event.status === "published" &&
    ts(event.registrationDeadline) != null &&
    now < ts(event.registrationDeadline);

  return {
    state,
    tab: stateToTab(state),
    isCaptain,
    canCancel,
    canReRegister,
    canWithdraw: state === CARD_STATES.TEAM_PENDING && team?.id != null,
  };
};

/* ── Дедупликация и сборка списка (§3, критично) ────────────────────────── */

/**
 * Одна карточка на СОБЫТИЕ: активная строка (registered|attended), иначе
 * последняя отменённая. Счётчики табов считают СОБЫТИЯ, не строки. Полная
 * история отмен — в подробностях события, не в списке. Черновики (draft)
 * сюда не попадают никогда (и /events/my их не отдаёт).
 */
export const buildCards = (rows, teamRows = []) => {
  const byEventId = new Map();

  for (const raw of rows) {
    if (!raw || raw.status === "draft") continue;
    const card = toCard(raw, raw.myTeam ?? null, null);
    const prev = byEventId.get(raw.id);
    if (!prev) {
      byEventId.set(raw.id, card);
      continue;
    }
    // Дедуп: активная строка приоритетнее отменённой; между равными —
    // свежая по id регистрации (повторный вход D6 создаёт новую строку).
    const rank = (c) =>
      c.registration && ACTIVE_REG_STATUSES.includes(c.registration.status)
        ? 2
        : 1;
    const a = rank(card);
    const b = rank(prev);
    if (
      a > b ||
      (a === b && (card.registration?.id ?? 0) > (prev.registration?.id ?? 0))
    ) {
      byEventId.set(raw.id, card);
    }
  }

  // Команды: обогащаем счётчиками из /teams/my и добавляем карточки
  // «Заявка на рассмотрении» для событий без регистрации.
  const teamByEventId = new Map();
  for (const t of teamRows ?? []) {
    if (!t?.eventId) continue;
    teamByEventId.set(t.eventId, t);
    const card = byEventId.get(t.eventId);
    if (card) {
      // Скрещиваем: счётчики + captainId + myMembership.
      const cfg = card.event.teamConfig;
      card.team = {
        id: card.team?.id ?? t.id,
        name: card.team?.name ?? t.name,
        myMembershipStatus:
          card.team?.myMembershipStatus ?? t.myMembership?.status ?? null,
        isUserCaptain: Boolean(
          card.team?.isUserCaptain ?? t.myMembership?.isCaptain,
        ),
        captainId: t.captainId ?? null,
        approvedCount: t.approvedCount ?? null,
        pendingCount: t.pendingCount ?? null,
        effectiveMin: cfg?.minSize ?? card.event.sport?.teamMinSize ?? null,
        effectiveMax: cfg?.maxSize ?? card.event.sport?.teamMaxSize ?? null,
      };
    }
  }

  return byEventId;
};

/* ── Загрузка (только существующие эндпоинты) ──────────────────────────── */

const fetchEventByIdQuiet = async (id) => {
  try {
    return await apiRequest(`/events/${id}`, { method: "GET" });
  } catch (e) {
    logError("[myRegistrations] событие заявки в команду не загрузилось:", e);
    return null;
  }
};

/**
 * Возвращает { cards, teams, gaps }. gaps — зафиксированные ограничения
 * текущего API (см. шапку файла): UI деградирует, не выдумывая данные.
 */
export const fetchMyRegistrations = async () => {
  const [myRows, teamRows] = await Promise.all([
    apiRequest("/events/my", { method: "GET" }),
    apiRequest("/teams/my", { method: "GET" }).catch(() => []),
  ]);

  const rows = Array.isArray(myRows) ? myRows : [];
  const teams = Array.isArray(teamRows) ? teamRows : [];

  const byEventId = buildCards(rows, teams);

  // События с заявкой в команду, где НЕТ регистрации: карточка
  // «Заявка на рассмотрении». Детали события добираем публичным
  // /events/:id (в /events/my его нет — регистрации-то нет).
  const pendingEvents = teams.filter(
    (t) =>
      t?.eventId &&
      t?.myMembership?.status === "pending" &&
      !byEventId.has(t.eventId),
  );
  for (const t of pendingEvents) {
    const raw = await fetchEventByIdQuiet(t.eventId);
    if (!raw || raw.status === "draft" || raw.status === "cancelled") continue;
    const card = toCard({ ...raw, userRegistration: null }, null, t);
    byEventId.set(t.eventId, card);
  }

  // Порядок вкладок задаётся на рендере (время течёт), здесь — стабильный
  // порядок обхода (по дате старта).
  const cards = Array.from(byEventId.values()).sort(
    (a, b) => ts(a.event.startDate) - ts(b.event.startDate),
  );

  return {
    cards,
    teams,
    // Г-1…Г-4 закрыты бэкендом (см. шапку); флаги остаются отчётом о
    // факте для вызывающего кода — UI читает поля терпимо, старый
    // бэкенд не ломает страницу.
    gaps: {
      cancelledRowsHidden: false, // Г-1 закрыт: отменённые строки приходят
      resultFieldsMissing: false, // Г-2 закрыт: «квитанция» заполнена
      cancelReasonNotAccepted: false, // Г-3 закрыт: тело принимается
      seasonClientSide: false, // Г-4 закрыт: season.code приходит из API
    },
  };
};

/* ── Действия (§7) — обёртки над существующими эндпоинтами ─────────────── */

/** Отписка. cancelReason — необязательный (Г-3 закрыт: сервер сохраняет). */
export const unregisterFromEvent = (eventId, cancelReason = null) =>
  apiRequest(`/events/${eventId}/unregister`, {
    method: "DELETE",
    body: JSON.stringify(cancelReason ? { cancelReason } : {}),
  });

/** Повторная запись (D6: новая строка легальна) — с прежним типом роли. */
export const reRegisterForEvent = (eventId, registrationType) =>
  apiRequest(`/events/${eventId}/register`, {
    method: "POST",
    body: JSON.stringify({ eventId, registrationType }),
  });

/** Отзыв заявки / выход из состава: TeamMember → left. */
export const withdrawTeamApplication = (teamId) =>
  apiRequest(`/teams/${teamId}/leave`, { method: "DELETE" });

/** Свежие счётчики для матрицы undo/confirm перед отпиской (§7). */
export const fetchEventSnapshot = async (eventId) => {
  const raw = await apiRequest(`/events/${eventId}`, { method: "GET" });
  return {
    currentParticipants: raw?.currentParticipants ?? null,
    maxParticipants: raw?.maxParticipants ?? null,
    published: raw?.status === "published",
    started: ts(raw?.startDate) != null && Date.now() >= ts(raw.startDate),
    myTeam: raw?.myTeam ?? null,
  };
};
