import { Link } from "react-router-dom";
import SafeImage from "../components/ui/SafeImage";
import { eventCover } from "../lib/sportFallback";
import {
  eventTierWord,
  eventTypeWord,
  registrationRoleLabel,
  scoringResultLabel,
} from "../lib/statuses";
import { pluralizeRu } from "../lib/format";
import { pluralizePoints } from "../lib/plural";
import { CARD_STATES, deriveCard } from "./myRegistrations";
import styles from "./MyEvents.module.css";

/**
 * MyEventRow — строка-карточка «Моих мероприятий» (НЕ витрина афиши):
 * дата-рейка слева, статус и действия справа. Вся строка кликабельна —
 * растянутой ссылкой названия (title-link ::after, кнопки поверх неё),
 * tab order = visual order: название → действия.
 *
 * Варианты (ТЗ §4/§6):
 *   активная запись · идёт сейчас · заявка в команду · отменено
 *   организатором · отменено пользователем · итоги подводятся /
 *   присутствие не отмечено · участие подтверждено · квитанция прошлого.
 */

/* Статус = точка + текст, никогда только цвет (§8). */
const STATE_BADGES = {
  [CARD_STATES.REGISTERED]: { label: "Вы записаны", tone: "steel" },
  [CARD_STATES.ONGOING]: { label: "Идёт сейчас", tone: "success" },
  [CARD_STATES.TEAM_PENDING]: { label: "Заявка на рассмотрении", tone: "steel" },
  [CARD_STATES.EVENT_CANCELLED]: {
    label: "Отменено организатором",
    tone: "danger",
  },
  [CARD_STATES.USER_CANCELLED_FUTURE]: { label: "Вы отменили запись", tone: "muted" },
  [CARD_STATES.RESULTS_PENDING]: { label: "Итоги подводятся", tone: "steel" },
  [CARD_STATES.ATTENDANCE_MISSING]: {
    label: "Присутствие не отмечено",
    tone: "warning",
  },
  [CARD_STATES.ATTENDED]: { label: "Участие подтверждено", tone: "success" },
  [CARD_STATES.USER_CANCELLED_PAST]: { label: "Запись отменена", tone: "muted" },
};

/* ── Иконки (один набор, декоративные — aria-hidden) ───────────────────── */

const Icon = ({ d, size = 16 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={styles.icon}
  >
    <path d={d} />
  </svg>
);

const PIN_D =
  "M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z";
const TEAM_D =
  "M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-2.99 1.34-2.99 3s1.33 3 2.99 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5.01 6.34 5.01 8S6.34 11 8 11zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z";
const TROPHY_D =
  "M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zM7 12h2v5H7zm4 0h2v5h-2zm4 0h2v5h-2z";
const MEDAL_D =
  "M12 2c-3.86 0-7 3.14-7 7 0 5.25 7 13 7 13s7-7.75 7-13c0-3.86-3.14-7-7-7zm0 2c2.76 0 5 2.24 5 5s-2.24 5-5 5-5-2.24-5-5 2.24-5 5-5z";
const CHECK_D =
  "M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z";
const ALERT_D =
  "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z";
const MAIL_D =
  "M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4-8 5-8-5V6l8 5 8-5v2z";
const RESULT_ICONS = {
  winner: TROPHY_D,
  prize: MEDAL_D,
  participation: CHECK_D,
};

/* ── Форматтеры строки ─────────────────────────────────────────────────── */

const MONTHS_SHORT = [
  "янв", "фев", "мар", "апр", "мая", "июн",
  "июл", "авг", "сен", "окт", "ноя", "дек",
];
const WEEKDAYS_SHORT = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

const hhmm = (iso) =>
  new Date(iso).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });

const dayShort = (iso) => `${MONTHS_SHORT[new Date(iso).getMonth()]}`;

/** Рейка: «24 / дек / пт / 18:00» + «до 18:00» при диапазоне. */
const railParts = (event) => {
  const start = new Date(event.startDate);
  const end = event.endDate ? new Date(event.endDate) : null;
  const sameDay = end && end.toDateString() === start.toDateString();
  return {
    day: String(start.getDate()),
    month: dayShort(event.startDate),
    weekday: WEEKDAYS_SHORT[start.getDay()],
    time: hhmm(event.startDate),
    endTime: end && sameDay ? hhmm(event.endDate) : null,
    endDay:
      end && !sameDay
        ? `до ${end.getDate()} ${MONTHS_SHORT[end.getMonth()]}`
        : null,
  };
};

/* ── Составные части строки ────────────────────────────────────────────── */

const Cover = ({ event }) => {
  const cover = eventCover(event);
  if (cover.type === "image") {
    return (
      <div className={styles.cover}>
        <SafeImage
          src={cover.url}
          alt=""
          className={styles.coverImg}
          loading="lazy"
        />
      </div>
    );
  }
  // Фолбэк Sport.icon + Sport.color; свотч обязан иметь собственную
  // границу 0.5px ink-7 (ТЗ §6).
  return (
    <div
      className={`${styles.cover} ${styles.coverSwatch}`}
      style={{ "--swatch": cover.color }}
    >
      {cover.icon ? (
        <img src={cover.icon} alt="" className={styles.coverIcon} />
      ) : (
        <span className={styles.coverLetter} aria-hidden="true">
          {(event.sport?.name ?? event.title).slice(0, 1).toUpperCase()}
        </span>
      )}
    </div>
  );
};

const StatusBadge = ({ state }) => {
  const badge = STATE_BADGES[state] ?? { label: state, tone: "steel" };
  return (
    <span className={`${styles.badge} ${styles[`badge_${badge.tone}`]}`}>
      <span className={styles.badgeDot} aria-hidden="true" />
      {badge.label}
    </span>
  );
};

const PointsExpectation = ({ event, role }) => {
  const points = role === "fan" ? event.fanPoints : event.participantPoints;
  if (!points) return null;
  // ink-12, tabular-nums, НЕ зелёный — обещание, не факт (ТЗ §6).
  return (
    <span className={styles.points}>
      +{points} за участие
    </span>
  );
};

/* ── Строка ────────────────────────────────────────────────────────────── */

const MyEventRow = ({
  card,
  now,
  rowIndex,
  busyEventId,
  onUnsubscribe,
  onReRegister,
  onWithdraw,
}) => {
  const d = deriveCard(card, now);
  const { event, registration, team } = card;
  const role = registration?.registrationType ?? "participant";
  const rail = railParts(event);
  const isBusy = busyEventId === event.id;

  // Мета: Sport · Тип · Масштаб · Сложность (level — сложность, НЕ уровень
  // программы). Пропуски не оставляем — только непустые части.
  const metaParts = [
    event.sport?.name,
    eventTypeWord(event.eventType),
    eventTierWord(event.tier),
    event.level,
  ].filter(Boolean);

  // Состав «5 из 6» — approvedCount из effectiveMax (§6).
  const rosterLabel =
    team?.approvedCount != null && team?.effectiveMax
      ? `${team.approvedCount} из ${team.effectiveMax}`
      : null;

  // Срочность: «Сегодня, 18:00» / «Через 2 дня»; дедлайн — только на
  // отменённых («Записаться снова до 20 дек») и у капитана (§6).
  // Дни считаем по КАЛЕНДАРНЫМ суткам, не по остатку часов: событие в
  // 18:00 при сейчас 16:00 — сегодня, не «завтра».
  const start = new Date(event.startDate);
  const startDay = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate(),
  );
  const daysLeft = Math.round(
    (startDay - new Date().setHours(0, 0, 0, 0)) / 86_400_000,
  );
  let urgency = null;
  let urgencyHot = false;
  if (d.state === CARD_STATES.REGISTERED) {
    if (daysLeft <= 0) {
      urgency = `Сегодня, ${rail.time}`;
      urgencyHot = true;
    } else if (daysLeft === 1) {
      urgency = `Завтра, ${rail.time}`;
      urgencyHot = true;
    } else {
      urgency = `Через ${daysLeft} ${pluralizeRu(daysLeft, "день", "дня", "дней")}`;
    }
  }
  const deadlineLabel = event.registrationDeadline
    ? `до ${new Date(event.registrationDeadline).getDate()} ${MONTHS_SHORT[new Date(event.registrationDeadline).getMonth()]}`
    : null;

  // Контакт организатора — на «Отменено организатором» и «Присутствие не
  // отмечено» (§4): письмо/телефон.
  const contactHref = event.contactEmail
    ? `mailto:${event.contactEmail}`
    : event.contactPhone
      ? `tel:${event.contactPhone}`
      : null;

  const result = registration?.result ?? null;
  const resultIcon = RESULT_ICONS[result];

  // Действия (§4/§7). После старта кнопки отписки НЕТ вовсе (не disabled).
  const showUnsubscribe = d.canCancel;
  const showReRegister = d.canReRegister;
  const showWithdraw = d.canWithdraw;

  return (
    <li
      className={`${styles.row} ${d.state === CARD_STATES.USER_CANCELLED_FUTURE ? styles.rowMuted : ""} ${d.state === CARD_STATES.EVENT_CANCELLED ? styles.rowAlert : ""}`}
      data-row-index={rowIndex}
      data-event={event.id}
      aria-labelledby={`evt-${event.id}-title`}
    >
      <div className={styles.rowBody}>
        {/* Дата-рейка: день/месяц/день недели/время, tabular-nums */}
        <div className={styles.rail} aria-hidden="true">
          <span className={styles.railDay}>{rail.day}</span>
          <span className={styles.railMonth}>{rail.month}</span>
          <span className={styles.railWeekday}>{rail.weekday}</span>
          <span className={styles.railTime}>{rail.time}</span>
          {rail.endTime && (
            <span className={styles.railTime}>— {rail.endTime}</span>
          )}
          {rail.endDay && <span className={styles.railTime}>{rail.endDay}</span>}
        </div>

        <Cover event={event} />

        <div className={styles.rowMain}>
          {/* Дата для скринридеров — одним понятным текстом, визуальная
              рейка ниже скрыта (перенос важнее truncation, §9). */}
          <span className={styles.srOnly}>
            {`${new Date(event.startDate).toLocaleDateString("ru-RU", {
              day: "numeric",
              month: "long",
              weekday: "long",
            })}, ${rail.time}${
              rail.endTime ? `—${rail.endTime}` : ""
            }`}
          </span>
          <h3 className={styles.title}>
            <Link
              id={`evt-${event.id}-title`}
              to={`/event/${event.id}`}
              className={styles.titleLink}
            >
              {event.title}
            </Link>
          </h3>

          {metaParts.length > 0 && (
            <p className={styles.meta}>{metaParts.join(" · ")}</p>
          )}

          <p className={styles.metaPlace}>
            <Icon d={PIN_D} size={14} />
            {event.location}
          </p>

          <p className={styles.metaRole}>
            {registration && (
              <span>
                {registrationRoleLabel(role, registration.isCaptain)}
              </span>
            )}
            {d.isCaptain && !registration && <span>Капитан</span>}
            {team?.name && (
              <span className={styles.metaTeam}>
                <Icon d={TEAM_D} size={14} />
                {team.name}
                {rosterLabel ? ` · ${rosterLabel}` : ""}
              </span>
            )}
            {/* Капитан: «Команда · N заявок» — вход в управление (§6) */}
            {d.isCaptain && team?.pendingCount > 0 && (
              <Link
                to={`/event/${event.id}`}
                className={styles.metaLink}
              >
                Команда · {team.pendingCount}{" "}
                {team.pendingCount === 1 ? "заявка" : "заявки"}
              </Link>
            )}
          </p>

          {/* Недобор состава у капитана при близком старте (§6) */}
          {d.isCaptain &&
            team?.approvedCount != null &&
            team?.effectiveMin &&
            team.approvedCount < team.effectiveMin &&
            daysLeft >= 0 &&
            daysLeft <= 3 && (
              <p className={styles.rosterWarn}>
                <Icon d={ALERT_D} size={14} />
                Не хватает {team.effectiveMin - team.approvedCount}{" "}
                {team.effectiveMin - team.approvedCount === 1 ? "игрока" : "игроков"} — старт близко
              </p>
            )}

          {/* Прошедшее — «квитанция достижения» (§6) */}
          {d.tab === "past" && d.state !== CARD_STATES.USER_CANCELLED_PAST && (
            <div className={styles.receipt}>
              {result && (
                <span className={styles.resultChip}>
                  {resultIcon && <Icon d={resultIcon} size={16} />}
                  {scoringResultLabel(result)}
                </span>
              )}
              {registration?.pointsAwarded != null && (
                <span className={styles.pointsFact}>
                  +{registration.pointsAwarded}{" "}
                  {pluralizePoints(registration.pointsAwarded)}
                </span>
              )}
              {/* Бонус-чипы — в раскрываемой расшифровке (§6) */}
              {(registration?.isCaptain || registration?.hasNomination || registration?.isInUniversityTeam) && (
                <details className={styles.receiptDetails}>
                  <summary>Расшифровка баллов</summary>
                  <div className={styles.receiptBonuses}>
                    {registration.isCaptain && (
                      <span className={styles.bonusChip}>Капитан · +30</span>
                    )}
                    {registration.hasNomination && (
                      <span className={styles.bonusChip}>Номинация</span>
                    )}
                    {registration.isInUniversityTeam && (
                      <span className={styles.bonusChip}>Сборная университета</span>
                    )}
                  </div>
                </details>
              )}
            </div>
          )}

          {/* Отмена пользователя: когда и причина (§6; дата — «15 декабря",
              не табличная — это контент, не чек). */}
          {d.state === CARD_STATES.USER_CANCELLED_PAST &&
            registration?.cancelledAt && (
              <p className={styles.cancelledNote}>
                {`Отменено ${new Date(registration.cancelledAt).toLocaleDateString("ru-RU", {
                  day: "numeric",
                  month: "long",
                })}${registration.cancelReason ? ` — ${registration.cancelReason}` : ""}`}
              </p>
            )}
        </div>

        <div className={styles.rowSide}>
          <StatusBadge state={d.state} />
          <PointsExpectation event={event} role={role} />
          <span
            className={`${styles.urgency} ${urgencyHot ? styles.urgencyHot : ""}`}
          >
            {urgency}
          </span>
          {/* Дедлайн — только у отменённых-будущих и капитана (§6) */}
          {d.state === CARD_STATES.USER_CANCELLED_FUTURE && deadlineLabel && (
            <span className={styles.urgency}>Записаться снова {deadlineLabel}</span>
          )}
          {d.isCaptain && deadlineLabel && d.tab === "active" && (
            <span className={styles.urgency}>Приём заявок {deadlineLabel}</span>
          )}

          <div className={styles.actions}>
            {showReRegister && (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary}`}
                disabled={isBusy}
                onClick={(e) => {
                  e.stopPropagation();
                  onReRegister(card);
                }}
              >
                {isBusy && <span className={styles.spinner} aria-hidden="true" />}
                Записаться снова
              </button>
            )}
            {showWithdraw && (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                disabled={isBusy}
                onClick={(e) => {
                  e.stopPropagation();
                  onWithdraw(card);
                }}
              >
                {isBusy && <span className={styles.spinner} aria-hidden="true" />}
                Отозвать заявку
              </button>
            )}
            {contactHref &&
              (d.state === CARD_STATES.EVENT_CANCELLED ||
                d.state === CARD_STATES.ATTENDANCE_MISSING) && (
                <a
                  href={contactHref}
                  className={`${styles.btn} ${styles.btnSecondary}`}
                >
                  <Icon d={MAIL_D} size={14} />
                  Организатору
                </a>
              )}
            {showUnsubscribe && (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnDangerGhost}`}
                disabled={isBusy}
                onClick={(e) => {
                  e.stopPropagation();
                  onUnsubscribe(card);
                }}
              >
                {isBusy && <span className={styles.spinner} aria-hidden="true" />}
                Отписаться
              </button>
            )}
            <Link
              to={`/event/${event.id}`}
              className={`${styles.btn} ${styles.btnSecondary}`}
            >
              Подробности
            </Link>
          </div>
        </div>
      </div>
    </li>
  );
};

export default MyEventRow;
