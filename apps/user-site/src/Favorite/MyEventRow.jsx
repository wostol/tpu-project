import { Link } from "react-router-dom";
import SafeImage from "../components/ui/SafeImage";
import {
  eventTierWord,
  eventTypeWord,
  scoringResultLabel,
} from "../lib/statuses";
import { pluralizeRu } from "../lib/format";
import { pluralizePoints } from "../lib/plural";
import { CARD_STATES, deriveCard } from "./myRegistrations";
import styles from "./MyEvents.module.css";

/**
 * MyEventRow — карточка-строка «Моих мероприятий» по референсу
 * my_events_cards.html (DESIGN v4.0): дата-рейка + свотч вида спорта
 * + тело (название-ссылка, мета, место, роль/баллы, команда, квитанция)
 * + правая колонка (статус-бейдж с точкой, срочность, действия).
 *
 * Ховер карточки — по гейту §8/§5.1: только цвет (фон → бренд-тинт
 * rgb(0 52 102 / .05), рамка ink-7 → ink-8, заголовок → navy) и только
 * под (hover:hover) и (pointer:fine) — на таче ховер не «прилипает».
 * Переходы — 150ms по кривой cubic-bezier(.23,1,.32,1), анимируются
 * только color/border-color/background-color.
 */

/* Статус = точка + текст, никогда только цвет (§8). Тона — пары §2.3. */
const STATE_BADGES = {
  [CARD_STATES.REGISTERED]: { label: "Вы записаны", tone: "brand" },
  [CARD_STATES.ONGOING]: { label: "Идёт сейчас", tone: "success" },
  [CARD_STATES.TEAM_PENDING]: {
    label: "Заявка на рассмотрении",
    tone: "neutral",
  },
  [CARD_STATES.EVENT_CANCELLED]: {
    label: "Отменено организатором",
    tone: "danger",
  },
  [CARD_STATES.USER_CANCELLED_FUTURE]: {
    label: "Вы отменили",
    tone: "neutral",
  },
  [CARD_STATES.RESULTS_PENDING]: { label: "Итоги подводятся", tone: "neutral" },
  [CARD_STATES.ATTENDANCE_MISSING]: {
    label: "Присутствие не отмечено",
    tone: "warning",
  },
  [CARD_STATES.ATTENDED]: { label: "Присутствие отмечено", tone: "success" },
  [CARD_STATES.USER_CANCELLED_PAST]: { label: "Вы отменили", tone: "neutral" },
};

/* ── Иконки: один набор, stroke currentColor 1.7, decorative ─────────── */

const I = (paths, size = 22, sw = 1.7) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth={sw}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {paths}
  </svg>
);

const IcPin = (size) =>
  I(
    <>
      <path d="M10 17s5.5-5 5.5-9a5.5 5.5 0 0 0-11 0c0 4 5.5 9 5.5 9z" />
      <circle cx="10" cy="8" r="2" />
    </>,
    size,
  );

const IcTrophy = (size) =>
  I(
    <>
      <path d="M6 4h8v4a4 4 0 0 1-8 0V4zM6 5.5H3.5V7a3 3 0 0 0 3 3M14 5.5h2.5V7a3 3 0 0 1-3 3M10 12v3M7 17.5h6M8.5 15h3v2.5h-3z" />
    </>,
    size,
  );

const IcMedal = (size) =>
  I(
    <>
      <circle cx="10" cy="12" r="4" />
      <path d="M7.5 8.5L5.5 3h3l1.5 4M12.5 8.5l2-5.5h-3l-1.5 4" />
    </>,
    size,
  );

const IcCheck = (size) => I(<path d="M5 10.5l3.5 3.5L15.5 7" />, size);

/* Иконка вида спорта для свотча (референс: цвет вида, тон-заливка 12%). */
const SPORT_ICON_PATHS = {
  run: (
    <>
      <path d="M9 18.5l3-4.5 2.5 1 2.5-3M6.5 13l2-2 3 1 2-3.5 3.5 1" />
      <circle cx="15.5" cy="5.5" r="1.6" />
    </>
  ),
  ball: (
    <>
      <circle cx="10" cy="10" r="6.5" />
      <path d="M3.5 10h13M10 3.5c2.5 3.5 2.5 9.5 0 13" />
    </>
  ),
  paddle: (
    <>
      <circle cx="10" cy="8.5" r="4.5" />
      <path d="M8 12.5l-3 4.5 2 1 2.5-3.5" />
    </>
  ),
  swim: (
    <>
      <path
        d="M3 15.5c2-1.5 4-1.5 6 0s4 1.5 6 0 4-1.5 6 0"
        transform="scale(.77)"
      />
      <circle cx="7.7" cy="6.5" r="1.6" />
      <path d="M4.5 11.5c2-1.5 4.5-1.5 6.5 0l3-2.5" />
    </>
  ),
  chess: (
    <>
      <path d="M6 16.5h8M7 16.5c0-2.5 1-3.5 1.5-4.5h3c.5 1 1.5 2 1.5 4.5M8.5 12V9.5h3V12M9 9.5V7h2v2.5" />
    </>
  ),
  ski: (
    <>
      <path d="M4 16.5h12.5M7 13.5l4.5-9M10 4.5h3" />
      <circle cx="14.5" cy="4.5" r="1.4" />
    </>
  ),
};

const SPORT_ICON_BY_CODE = {
  run: "run",
  athletics: "run",
  ofp: "run",
  football: "ball",
  football_3x3: "ball",
  basketball_5x5: "ball",
  basketball_3x3: "ball",
  volleyball: "ball",
  table_tennis: "paddle",
  tennis: "paddle",
  swimming: "swim",
  chess: "chess",
  ski: "ski",
};

const RESULT_ICONS = {
  winner: IcTrophy,
  prize: IcMedal,
  participation: IcCheck,
};

/* Тон статус-бейджа → имя класса CSS-модуля. Прямая шаблонная строка
   `badge_${tone}` не находила класс (в модуле — badgeNeutral, не
   badge_neutral): бейджи карточек теряли тон в обеих темах. */
const BADGE_TONE_CLASS = {
  neutral: "badgeNeutral",
  brand: "badgeBrand",
  success: "badgeSuccess",
  danger: "badgeDanger",
  warning: "badgeWarning",
};

/* ── Форматтеры строки ─────────────────────────────────────────────── */

const MONTHS_SHORT = [
  "янв",
  "фев",
  "мар",
  "апр",
  "мая",
  "июн",
  "июл",
  "авг",
  "сен",
  "окт",
  "ноя",
  "дек",
];
const MONTHS_FULL = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];
const WEEKDAYS_SHORT = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const WEEKDAYS_FULL = [
  "воскресенье",
  "понедельник",
  "вторник",
  "среда",
  "четверг",
  "пятница",
  "суббота",
];

const hhmm = (iso) =>
  new Date(iso).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });

/* ── Свотч вида спорта: тон 12% + иконка цветом (референс) ──────────── */

const Swatch = ({ event }) => {
  if (event.coverUrl) {
    return (
      <span className={styles.swatch}>
        <SafeImage src={event.coverUrl} alt="" className={styles.swatchImg} />
      </span>
    );
  }
  const iconKey = SPORT_ICON_BY_CODE[event.sport?.code] ?? "ball";
  const color = /^#[0-9a-fA-F]{6}$/.test(event.sport?.color ?? "")
    ? event.sport.color
    : "#003466";
  return (
    <span className={styles.swatch} style={{ "--swatch-tint": `${color}1f` }}>
      <span className={styles.swatchIcon} style={{ color }}>
        {I(SPORT_ICON_PATHS[iconKey], 34)}
      </span>
    </span>
  );
};

/* ── Карточка ────────────────────────────────────────────────────────── */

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
  const isBusy = busyEventId === event.id;
  const badgeToneClass =
    styles[BADGE_TONE_CLASS[STATE_BADGES[d.state]?.tone ?? "neutral"]] ??
    styles.badgeNeutral;

  // Мета: Sport · Тип · Масштаб · Сложность. Пропусков не оставляем.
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

  /* Срочность: «Сегодня · 18:00» / «Завтра…» / «Через N дн.»; дни — по
     календарным суткам (18:00 при сейчас 16:00 — сегодня, не завтра). */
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
      urgency = `Сегодня · ${hhmm(event.startDate)}`;
      urgencyHot = true;
    } else if (daysLeft === 1) {
      urgency = `Завтра · ${hhmm(event.startDate)}`;
    } else {
      urgency = `Через ${daysLeft} ${pluralizeRu(daysLeft, "день", "дня", "дней")} · ${hhmm(event.startDate)}`;
    }
  }

  const deadlineNote = event.registrationDeadline
    ? `до ${new Date(event.registrationDeadline).getDate()} ${MONTHS_SHORT[new Date(event.registrationDeadline).getMonth()]}`
    : null;

  const contactHref = event.contactEmail
    ? `mailto:${event.contactEmail}`
    : event.contactPhone
      ? `tel:${event.contactPhone}`
      : null;

  const result = registration?.result ?? null;
  const ResultIcon = result ? (RESULT_ICONS[result] ?? IcCheck) : null;

  const showUnsubscribe = d.canCancel;
  const showReRegister = d.canReRegister;
  const showWithdraw = d.canWithdraw;

  const cancelledDate = registration?.cancelledAt
    ? `${new Date(registration.cancelledAt).getDate()} ${MONTHS_FULL[new Date(registration.cancelledAt).getMonth()]}`
    : null;

  return (
    <li
      className={styles.item}
      data-row-index={rowIndex}
      data-event={event.id}
      role="listitem"
      aria-labelledby={`evt-${event.id}-title`}
    >
      <article
        className={`${styles.card}${d.state === CARD_STATES.EVENT_CANCELLED ? ` ${styles.cardAlert}` : ""}`}
      >
        {/* Дата-рейка: день/месяц/день-недели · время, tabular-nums;
            полная дата для скринридеров — одним текстом ниже в теле. */}
        <div className={styles.rack} aria-hidden="true">
          <span className={styles.rackDay}>{start.getDate()}</span>
          <span className={styles.rackMon}>
            {MONTHS_SHORT[start.getMonth()]}
          </span>
          <span className={styles.rackWd}>
            {WEEKDAYS_SHORT[start.getDay()]} · {hhmm(event.startDate)}
          </span>
        </div>

        <Swatch event={event} />

        <div className={styles.cardBody}>
          <span className={styles.srOnly}>
            {`${start.getDate()} ${MONTHS_FULL[start.getMonth()]}, ${WEEKDAYS_FULL[start.getDay()]}, ${hhmm(event.startDate)}`}
          </span>
          <h3 className={styles.cardTitle}>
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

          <p className={styles.place}>
            {IcPin(15)}
            <span>{event.location}</span>
          </p>

          <div className={styles.roleLine}>
            {d.state !== CARD_STATES.TEAM_PENDING && (
              <span className={`${styles.badge} ${styles.badgeNeutral}`}>
                {role === "fan" ? "Болельщик" : "Участник"}
              </span>
            )}
            {d.isCaptain && (
              <span className={`${styles.badge} ${styles.badgeBrand}`}>
                Капитан
              </span>
            )}
            {(d.state === CARD_STATES.REGISTERED ||
              d.state === CARD_STATES.TEAM_PENDING) && (
              <span className={styles.pointsInline}>
                {role === "fan"
                  ? `+${event.fanPoints}`
                  : `+${event.participantPoints}`}{" "}
                за участие
              </span>
            )}
          </div>

          {team?.name && (
            <p className={styles.teamLine}>
              Команда «{team.name}»
              {rosterLabel && (
                <>
                  {" · состав "}
                  <b className={styles.num}>{rosterLabel}</b>
                </>
              )}
              {d.isCaptain && team.pendingCount > 0 && (
                <>
                  {" · "}
                  <Link to={`/event/${event.id}`} className={styles.teamLink}>
                    Команда · {team.pendingCount}{" "}
                    {pluralizeRu(
                      team.pendingCount,
                      "заявка",
                      "заявки",
                      "заявок",
                    )}
                  </Link>
                </>
              )}
              {/* Недобор состава при близком старте (§6) */}
              {d.isCaptain &&
                team.approvedCount != null &&
                team.effectiveMin != null &&
                team.approvedCount < team.effectiveMin &&
                daysLeft >= 0 &&
                daysLeft <= 3 && (
                  <>
                    <br />
                    <span className={styles.warnInline}>
                      Не хватает {team.effectiveMin - team.approvedCount}{" "}
                      {team.effectiveMin - team.approvedCount === 1
                        ? "игрока"
                        : "игроков"}{" "}
                      до старта
                    </span>
                  </>
                )}
            </p>
          )}

          {/* Прошедшее — «квитанция достижения» (§6) */}
          {d.tab === "past" && d.state !== CARD_STATES.USER_CANCELLED_PAST && (
            <div className={styles.receiptRow}>
              {result && (
                <p className={styles.receipt}>
                  {ResultIcon && (
                    <span className={styles.receiptIcon}>{ResultIcon(15)}</span>
                  )}
                  <span>{scoringResultLabel(result)}</span>
                </p>
              )}
              {registration?.pointsAwarded != null && (
                <p className={styles.resultPts}>
                  +{registration.pointsAwarded}
                </p>
              )}
              {(registration?.isCaptain ||
                registration?.hasNomination ||
                registration?.isInUniversityTeam) && (
                <details className={styles.bonus}>
                  <summary>Что учтено в баллах</summary>
                  <div className={styles.bonusChips}>
                    {registration.isCaptain && (
                      <span className={`${styles.bonusChip} ${styles.num}`}>
                        Капитан +30
                      </span>
                    )}
                    {registration.hasNomination && (
                      <span className={styles.bonusChip}>Номинация</span>
                    )}
                    {registration.isInUniversityTeam && (
                      <span className={styles.bonusChip}>Сборная ТПУ</span>
                    )}
                  </div>
                </details>
              )}
            </div>
          )}

          {/* Отмена пользователя: когда и причина (§6). */}
          {d.state === CARD_STATES.USER_CANCELLED_PAST && cancelledDate && (
            <p className={styles.cancelNote}>
              Отменили {cancelledDate}
              {registration?.cancelReason
                ? ` · причина: ${registration.cancelReason}`
                : ""}
            </p>
          )}
        </div>

        <div className={styles.cardSide}>
          <span className={`${styles.badge} ${badgeToneClass}`}>
            <span className={styles.badgeDot} aria-hidden="true" />
            {STATE_BADGES[d.state]?.label ?? d.state}
          </span>

          {urgency && (
            <p
              className={`${styles.urgency} ${urgencyHot ? styles.urgencyHot : ""}`}
            >
              {urgency}
            </p>
          )}

          {/* Дедлайн — только у отменённых-будущих и капитана (§6) */}
          {d.state === CARD_STATES.USER_CANCELLED_FUTURE && deadlineNote && (
            <p className={styles.urgency}>Записаться снова {deadlineNote}</p>
          )}
          {d.isCaptain && deadlineNote && d.tab === "active" && (
            <p className={styles.urgency}>Приём заявок {deadlineNote}</p>
          )}

          <div className={styles.cardActions}>
            <Link
              to={`/event/${event.id}`}
              className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
            >
              Подробности
            </Link>
            {showReRegister && (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSm}`}
                disabled={isBusy}
                onClick={() => onReRegister(card)}
              >
                {isBusy && (
                  <span className={styles.spinner} aria-hidden="true" />
                )}
                Записаться снова
              </button>
            )}
            {showWithdraw && (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
                disabled={isBusy}
                onClick={() => onWithdraw(card)}
              >
                {isBusy && (
                  <span className={styles.spinner} aria-hidden="true" />
                )}
                Отозвать заявку
              </button>
            )}
            {contactHref &&
              (d.state === CARD_STATES.EVENT_CANCELLED ||
                d.state === CARD_STATES.ATTENDANCE_MISSING) && (
                <a
                  href={contactHref}
                  className={`${styles.btn} ${styles.btnSecondary} ${styles.btnSm}`}
                >
                  Организатору
                </a>
              )}
            {showUnsubscribe && (
              <button
                type="button"
                className={`${styles.btn} ${styles.btnDanger} ${styles.btnSm}`}
                disabled={isBusy}
                onClick={() => onUnsubscribe(card)}
              >
                {isBusy && (
                  <span className={styles.spinner} aria-hidden="true" />
                )}
                Отписаться
              </button>
            )}
          </div>
        </div>
      </article>
    </li>
  );
};

export default MyEventRow;
