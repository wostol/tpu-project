import styles from "./EventCard.module.css";
import { useNavigate } from "react-router-dom";
// Аудит «Мероприятия» (P0, фото-политика): обложка либо занимает медиа-зону
// целиком (object-fit: cover + scrim снизу), либо отсутствует и уступает
// место плакатному фолбэку — градиент вида спорта + крупный глиф в углу.
// Промежуточного состояния «фото-марка по центру градиента» больше нет.
import { eventCover, sportIcon } from "../lib/sportFallback";
import { imageUrl } from "../config";
import lionLogo from "../image/lionsib.svg";

const pluralSpots = (n) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return "мест";
  if (m10 === 1) return "место";
  if (m10 >= 2 && m10 <= 4) return "места";
  return "мест";
};

/** «18 дек» — короткий формат даты для чипа и мета-строки. */
const shortDate = (iso) => {
  if (!iso) return "";
  return new Date(iso)
    .toLocaleDateString("ru-RU", { day: "numeric", month: "short" })
    .replace(/\.$/, "");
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
  if (ms <= 0) return "";
  const h = Math.floor(ms / 3600000);
  const m = Math.round((ms % 3600000) / 60000);
  if (h && !m) return `${h} ч`;
  if (!h && m) return `${m} мин`;
  return `${h} ч ${m} мин`;
};

const EventCard = ({ event, isPast = false }) => {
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

  const navigate = useNavigate();
  const cover = eventCover(event);

  const handleCardClick = (e) => {
    if (e.target.closest("button")) return;
    navigate(`/event/${id}`);
  };

  // Единый формат мета-строки: «18 дек · 19:00 · 3 ч · Спорткомплекс…».
  const date = shortDate(startDate);
  const time = shortTime(startDate);
  const duration = shortDuration(startDate, endDate);
  const metaParts = [
    date && time ? `${date} · ${time}` : date || time,
    duration,
    location,
  ].filter(Boolean);
  const metaLine = metaParts.join(" · ");

  const deadlineDate = shortDate(registrationDeadline);
  const registrationClosed = registrationDeadline
    ? new Date(registrationDeadline) < new Date()
    : false;

  // Статус отвечает на вопрос «можно ли ещё записаться» — в покое, без ховера.
  const spotsLeft =
    typeof maxParticipants === "number"
      ? Math.max(0, maxParticipants - (currentParticipants || 0))
      : null;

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
  } else if (spotsLeft !== null) {
    statusChip = `Осталось ${spotsLeft} ${pluralSpots(spotsLeft)}`;
    statusTone = spotsLeft <= 5 ? "warn" : "ok";
  }

  const sportGlyph = sportIcon(sport);
  const sportName = sport?.name ?? "Клубное мероприятие";

  return (
    <article
      className={`${styles.card} ${isPast ? styles.cardPast : ""}`}
      onClick={handleCardClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigate(`/event/${id}`);
        }
      }}
      tabIndex={0}
      role="link"
      aria-label={`Мероприятие: ${title}`}
    >
      {/* Медиа-зона 16:9: обложка на всю зону либо плакатный фолбэк
          (глиф спорта смещён в угол, а не в центр). Снизу — scrim
          с чипом вида спорта и датой. */}
      <div className={styles.media}>
        {cover.type === "image" ? (
          <img
            src={imageUrl(cover.url)}
            alt=""
            className={styles.mediaImage}
            loading="lazy"
          />
        ) : (
          <div
            className={styles.mediaPoster}
            style={{ "--sport-color": cover.color }}
          >
            <img
              src={sportGlyph ?? lionLogo}
              alt=""
              aria-hidden="true"
              className={styles.mediaGlyph}
            />
          </div>
        )}
        <div className={styles.scrim} aria-hidden="true" />
        <span className={styles.sportChip}>
          {sportGlyph && <img src={sportGlyph} alt="" aria-hidden="true" />}
          {sportName}
        </span>
        <time className={styles.dateChip} dateTime={startDate ?? undefined}>
          {date}
        </time>
      </div>

      {/* Тело карточки: всё важное видно в покое (аудит P1). */}
      <div className={styles.body}>
        <h2 className={styles.title}>{title}</h2>

        {metaLine && <p className={styles.meta}>{metaLine}</p>}

        {(participantPoints || fanPoints) && (
          <div className={styles.chips}>
            {participantPoints ? (
              <span className={styles.chipPoints}>
                +{participantPoints} участнику
              </span>
            ) : null}
            {fanPoints ? (
              <span className={`${styles.chipPoints} ${styles.chipPointsFan}`}>
                +{fanPoints} болельщику
              </span>
            ) : null}
          </div>
        )}

        <div className={styles.footer}>
          {registrationDeadline && !isPast && !registrationClosed && (
            <span className={styles.deadline}>
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                {/* P2: дедлайн — календарь, а не глобус. */}
                <path d="M9 11H7v2h2v-2zm4 0h-2v2h2v-2zm4 0h-2v2h2v-2zm2-7h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V9h14v11z" />
              </svg>
              Регистрация до {deadlineDate}
            </span>
          )}
          {statusChip && (
            <span className={`${styles.statusChip} ${styles[statusTone]}`}>
              {statusChip}
            </span>
          )}
          {/* Аффорданс клика: стрелка проявляется на ховере/фокусе,
              но не несёт информации — контент доступен без мыши. */}
          <svg
            className={styles.arrow}
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8-8-8z" />
          </svg>
        </div>
      </div>
    </article>
  );
};

export default EventCard;
