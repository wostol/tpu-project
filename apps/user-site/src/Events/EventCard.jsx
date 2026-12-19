import { Link } from "react-router-dom";
import styles from "./EventCard.module.css";
import { eventCover } from "../lib/sportFallback";
import { imageUrl } from "../config";

/* ============================================================
EventCard v8 — navy-плакат по DESIGN v2 §2.4.
Семантика: настоящая ссылка stretched-link (Enter, средняя кнопка,
«открыть в новой вкладке», контекстное меню — нативно; Space больше
не перехватывается, aria-label не дублирует заголовок).
Ховер — один эффект: диагональный блик + плотнее black drop.
Оправа (SVG dashoffset) удалена: paint-свойство против §5.
Список: обложка НЕ рендерится, слева — увеличенный календарный
тайл даты как якорь сравнения; справа рельса статуса/дедлайна.
Радиусы: card 12, surface 8. Фокус — ink-10 наружу (виден на ground).
============================================================ */

const pluralSpots = (n) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return "мест";
  if (m10 === 1) return "место";
  if (m10 >= 2 && m10 <= 4) return "места";
  return "мест";
};

/** Календарный тайл: «23» + «дек» — день и месяц по отдельности. */
const dateParts = (iso) => {
  if (!iso) return { day: "", mon: "" };
  const d = new Date(iso);
  return {
    day: d.toLocaleDateString("ru-RU", { day: "numeric" }),
    mon: d.toLocaleDateString("ru-RU", { month: "short" }).replace(/\.$/, ""),
  };
};

const shortTime = (iso) =>
  iso
    ? new Date(iso).toLocaleTimeString("ru-RU", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";

/** «3 ч» / «1 ч 30 мин» — длительность для мета-строки. */
const shortDuration = (start, end) => {
  if (!start || !end) return "";
  const ms = new Date(end) - new Date(start);
  if (!Number.isFinite(ms) || ms <= 0) return "";
  let h = Math.floor(ms / 3600000);
  let m = Math.round((ms % 3600000) / 60000);
  if (m === 60) {
    h += 1;
    m = 0;
  }
  if (h && !m) return `${h} ч`;
  if (!h && m) return `${m} мин`;
  return `${h} ч ${m} мин`;
};

/** Полная дата для скринридеров: тайл декоративный (aria-hidden).
    Время НЕ дублируется — оно уже видно в мета-строке (§7). */
const fullDate = (iso) =>
  iso
    ? new Date(iso).toLocaleDateString("ru-RU", {
        day: "numeric",
        month: "long",
      })
    : "";

/* Один набор иконок, один stroke 1.4, decorative — aria-hidden. */
const StrokeIcon = ({ size = 16, className, children }) => (
  <svg
    className={className}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    {children}
  </svg>
);
const IconClock = () => (
  <StrokeIcon>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 1.8" />
  </StrokeIcon>
);
const IconPin = () => (
  <StrokeIcon>
    <path d="M12 21.5S5 15.8 5 10.5a7 7 0 0 1 14 0c0 5.3-7 11-7 11Z" />
    <circle cx="12" cy="10.5" r="2.5" />
  </StrokeIcon>
);
const IconCal = () => (
  <StrokeIcon>
    <rect x="4" y="5.5" width="16" height="15" rx="2" />
    <path d="M8 3v4M16 3v4M4 10.5h16" />
  </StrokeIcon>
);
const IconArrow = () => (
  <StrokeIcon size={18} className={styles.arrow}>
    <path d="M4 12h15M13.5 6l6 6-6 6" />
  </StrokeIcon>
);

const EventCard = ({
  event,
  isPast = false,
  layout = "grid",
  headingLevel = 2,
}) => {
  const {
    id,
    title,
    startDate,
    endDate,
    location,
    participantPoints,
    fanPoints,
    registrationDeadline,
    status,
    maxParticipants,
    currentParticipants,
    sport,
  } = event;

  const cover = eventCover(event);
  const { day, mon } = dateParts(startDate);
  const time = shortTime(startDate);
  const duration = shortDuration(startDate, endDate);
  const deadline = dateParts(registrationDeadline);
  const deadlineDate = deadline.day ? `${deadline.day} ${deadline.mon}` : "";
  const registrationClosed = registrationDeadline
    ? new Date(registrationDeadline) < new Date()
    : false;

  /* Статус отвечает на вопрос «можно ли ещё записаться» — в покое.
     maxParticipants = 0/null трактуем как «лимит не настроен». */
  const total =
    typeof maxParticipants === "number" && maxParticipants > 0
      ? maxParticipants
      : null;
  const spotsLeft =
    total !== null ? Math.max(0, total - (currentParticipants || 0)) : null;

  let statusChip = null;
  let statusTone = "";
  if (isPast || status === "completed") {
    statusChip = "Завершено";
    statusTone = "muted";
  } else if (status === "cancelled") {
    statusChip = "Отменено";
    statusTone = "danger";
  } else if (registrationClosed) {
    statusChip = "Регистрация закрыта";
    statusTone = "muted";
  } else if (spotsLeft === 0) {
    statusChip = "Мест нет";
    statusTone = "danger";
  } else if (spotsLeft !== null && spotsLeft > Math.ceil(total * 0.2)) {
    statusChip = "Регистрация открыта";
    statusTone = "ok";
  } else if (spotsLeft !== null) {
    statusChip = `Осталось ${spotsLeft} ${pluralSpots(spotsLeft)}`;
    statusTone = spotsLeft <= 5 ? "warn" : "ok";
  } else {
    statusChip = "Регистрация открыта";
    statusTone = "ok";
  }

  const sportName = sport?.name ?? "Клубное мероприятие";
  const Heading = `h${headingLevel}`;
  /* В списке обложка не нужна: дата = тайл слева, вид спорта = чип.
     Не рендерим <img> вовсе — экономия запросов и нет layout-shift. */
  const showCover = layout === "grid";

  return (
    <article
      className={[
        styles.card,
        layout === "list" ? styles.cardList : "",
        isPast ? styles.cardPast : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* Медиа-зона. В сетке: фото/постер на весь блок + тайл поверх.
          В списке: только увеличенный тайл даты (картинки нет). */}
      <div className={styles.media}>
        {showCover &&
          (cover.type === "image" ? (
            <img
              src={imageUrl(cover.url)}
              alt=""
              className={styles.img}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className={styles.poster} aria-hidden="true">
              {cover.icon && (
                <img
                  src={cover.icon}
                  alt=""
                  className={styles.posterImg}
                  loading="lazy"
                  decoding="async"
                />
              )}
            </div>
          ))}
        {day && (
          <div className={styles.dateTile} aria-hidden="true">
            <b>{day}</b>
            <span>{mon}</span>
          </div>
        )}
      </div>

      {/* Панель: категория + баллы → заголовок → мета → футер.
          В списке футер становится правой рельсой (CSS grid). */}
      <div className={styles.panel}>
        <span className={styles.srOnly}>{fullDate(startDate)}</span>

        <div className={styles.tags}>
          <span className={styles.sportChip} title={sportName}>
            {sportName}
          </span>
          {participantPoints ? (
            <span className={styles.pointsChip}>
              +{participantPoints} участнику
            </span>
          ) : null}
          {fanPoints ? (
            <span className={styles.pointsChip}>+{fanPoints} болельщику</span>
          ) : null}
        </div>

        <Heading className={styles.title} title={title}>
          <Link to={`/event/${id}`} className={styles.stretch} title={title}>
            {title}
          </Link>
        </Heading>

        {(time || location) && (
          <p className={styles.meta}>
            {time && (
              <>
                <IconClock />
                <span>{duration ? `${time} · ${duration}` : time}</span>
              </>
            )}
            {time && location && (
              <span className={styles.dot} aria-hidden="true">
                ·
              </span>
            )}
            {location && (
              <>
                <IconPin />
                <span className={styles.loc} title={location}>
                  {location}
                </span>
              </>
            )}
          </p>
        )}

        <div className={styles.footer}>
          {registrationDeadline && !isPast && !registrationClosed && (
            <span className={styles.deadline}>
              <IconCal />
              <span className={styles.deadlineText}>
                Регистрация до {deadlineDate}
              </span>
            </span>
          )}
          {statusChip && (
            <span className={`${styles.statusChip} ${styles[statusTone]}`}>
              {statusChip}
            </span>
          )}
          <IconArrow />
        </div>
      </div>
    </article>
  );
};

export default EventCard;
