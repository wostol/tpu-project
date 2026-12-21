import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import useEventStore, {
  useEvents,
  useEventLoading,
  useEventError,
} from "../Events/eventStore";
import { checkAuthAndRefresh } from "../auth/apiClient";
import { error as logError } from "../lib/logger";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import SafeImage from "../components/ui/SafeImage";
import { EventsListSkeleton } from "../components/ui/Skeleton";
import styles from "./MyEvents.module.css";

/* Фото-обложки мероприятий: в БД у события нет картинки, поэтому
   подбираем локально — по ключевым словам названия, иначе по хэшу id. */
import skiPhoto from "./assets/ski.png";
import tennisPhoto from "./assets/tennis.png";
import footballPhoto from "./assets/football.png";
import volleyballPhoto from "./assets/volleyball.png";
import athleticsPhoto from "./assets/athletics.png";
import chessPhoto from "./assets/chess.png";
import streetballPhoto from "./assets/streetball.png";
import swimmingPhoto from "./assets/swimming.png";

const PHOTOS = [
  skiPhoto,
  tennisPhoto,
  footballPhoto,
  volleyballPhoto,
  athleticsPhoto,
  chessPhoto,
  streetballPhoto,
  swimmingPhoto,
];

/* Семантический подбор обложки по ключевым словам названия,
   иначе — детерминированный выбор по id (карточка всегда одинаковая). */
const PHOTO_KEYWORDS = [
  { re: /лыж/i, photo: skiPhoto },
  { re: /теннис/i, photo: tennisPhoto },
  { re: /футбол/i, photo: footballPhoto },
  { re: /волейбол/i, photo: volleyballPhoto },
  { re: /стритбол|баскетбол/i, photo: streetballPhoto },
  { re: /заплыв|плаван|бассейн/i, photo: swimmingPhoto },
  { re: /бег|кросс|спартакиад|л[её]гк|забег|спорт/i, photo: athleticsPhoto },
  { re: /шахмат|интеллект|квиз|турнир разум/i, photo: chessPhoto },
];

const pickPhoto = (event) => {
  if (event.image) return event.image; // на будущее, если появится поле
  const title = String(event.title ?? "");
  const byKeyword = PHOTO_KEYWORDS.find((k) => k.re.test(title));
  if (byKeyword) return byKeyword.photo;
  const key = String(event.id ?? title ?? "event");
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return PHOTOS[hash % PHOTOS.length];
};

/* ========================================
   Форматтеры
======================================== */
const MONTHS_GENITIVE = [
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

const formatDate = (isoString) => {
  if (!isoString) return "";
  const d = new Date(isoString);
  return `${d.getDate()} ${MONTHS_GENITIVE[d.getMonth()]} ${d.getFullYear()}`;
};

const formatTime = (isoString) => {
  if (!isoString) return "";
  return new Date(isoString).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
};

/* ========================================
   Статусы и роли
======================================== */
const STATUS_CONFIG = {
  registration: { label: "Регистрация", cls: "statusRegistration" },
  confirmed: { label: "Подтверждено", cls: "statusConfirmed" },
  completed: { label: "Завершено", cls: "statusCompleted" },
  cancelled: { label: "Отменено", cls: "statusCancelled" },
};

const ROLE_LABELS = {
  participant: "Участник",
  fan: "Болельщик",
  organizer: "Организатор",
};

/* Завершённость: по статусу события либо по дате окончания. */
const isFinished = (event, now = Date.now()) =>
  event.status === "completed" ||
  new Date(event.endDate || event.startDate).getTime() < now;

const isCancelled = (event) => event.status === "cancelled";

const FILTERS = [
  { key: "active", label: "Активные" },
  { key: "completed", label: "Завершённые" },
  { key: "all", label: "Все" },
];

/* ========================================
   Иконки
======================================== */
const CalendarIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M19 4h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 20c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 16H5V10h14v10zM5 6v2h14V6H5z" />
  </svg>
);

const ClockIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z" />
  </svg>
);

const PinIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />
  </svg>
);

const ArrowIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z" />
  </svg>
);

const UserIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
  </svg>
);

const ChevronIcon = ({ rotated }) => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    style={{
      transform: rotated ? "rotate(180deg)" : "none",
      transition: "transform .25s ease",
    }}
  >
    <path d="M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z" />
  </svg>
);

const CloseIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
  </svg>
);

/* ========================================
   Карточка мероприятия в списке
======================================== */
const EventListItem = ({ event, isSelected, onSelect, onOpenDetails }) => {
  const finished = isFinished(event);
  const cancelled = isCancelled(event);
  const statusConfig =
    STATUS_CONFIG[event.status] || STATUS_CONFIG.registration;
  const role = event.myRole || "participant";
  const points = role === "fan" ? event.fanPoints : event.participantPoints;

  const handleKeyDown = (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(event);
    }
  };

  return (
    <article
      className={[
        styles.card,
        isSelected ? styles.cardSelected : "",
        finished ? styles.cardFinished : "",
      ].join(" ")}
      onClick={() => onSelect(event)}
      onKeyDown={handleKeyDown}
      role="button"
      tabIndex={0}
      aria-pressed={isSelected}
      aria-label={`Мероприятие: ${event.title}`}
    >
      <div className={styles.cardPhoto}>
        <SafeImage
          src={pickPhoto(event)}
          alt={event.title}
          className={styles.cardPhotoImg}
        />
      </div>

      <div className={styles.cardBody}>
        <h3 className={styles.cardTitle}>{event.title}</h3>

        <div className={styles.cardMeta}>
          <span className={styles.metaItem}>
            <CalendarIcon />
            {formatDate(event.startDate)}
          </span>
          <span className={styles.metaDot} aria-hidden="true">
            •
          </span>
          <span className={styles.metaItem}>
            <ClockIcon />в {formatTime(event.startDate)}
          </span>
        </div>

        <div className={styles.cardMeta}>
          <span className={styles.metaItem}>
            <PinIcon />
            {event.location}
          </span>
        </div>

        <div className={styles.cardFooter}>
          <div className={styles.cardBadges}>
            <span
              className={`${styles.statusBadge} ${styles[statusConfig.cls]}`}
            >
              {statusConfig.label}
            </span>
            <span className={styles.pointsBadge}>+{points} баллов</span>
            <span className={styles.categoryBadge}>
              {event.eventType === "sport" ? "Спорт" : "Мероприятие"}
            </span>
          </div>

          <div className={styles.cardActions}>
            {!finished && !cancelled && (
              <button
                type="button"
                className={styles.ghostUnsubscribeBtn}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenDetails("unsubscribe", event.id);
                }}
              >
                Отписаться
              </button>
            )}
            <button
              type="button"
              className={styles.detailsBtn}
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetails("navigate", event.id);
              }}
            >
              Подробнее
              <ArrowIcon />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
};

/* ========================================
   Панель деталей (правая колонка / шторка)
======================================== */
const DetailPanel = ({ event, isDetailsLoading, onOpenDetails, onClose }) => {
  const finished = isFinished(event);
  const cancelled = isCancelled(event);
  const statusConfig =
    STATUS_CONFIG[event.status] || STATUS_CONFIG.registration;
  const role = event.myRole || "participant";
  const points = role === "fan" ? event.fanPoints : event.participantPoints;

  const max = event.maxParticipants || 0;
  const current = event.currentParticipants || 0;
  const progressPercent =
    max > 0 ? Math.min(100, Math.round((current / max) * 100)) : 0;

  const description =
    event.fullDescription || event.description || "Описание пока не добавлено.";

  return (
    <div className={styles.panel} key={event.id}>
      <button
        type="button"
        className={styles.panelClose}
        onClick={onClose}
        aria-label="Закрыть панель"
      >
        <CloseIcon />
      </button>

      <div className={styles.panelPhoto}>
        <SafeImage
          src={pickPhoto(event)}
          alt={event.title}
          className={styles.panelPhotoImg}
        />
      </div>

      <div className={styles.panelContent}>
        <h2 className={styles.panelTitle}>{event.title}</h2>

        <div className={styles.panelMeta}>
          <span className={`${styles.statusBadge} ${styles[statusConfig.cls]}`}>
            {statusConfig.label}
          </span>
          <span className={styles.pointsBadge}>+{points} баллов</span>
          <span className={styles.categoryBadge}>
            {event.eventType === "sport" ? "Спорт" : "Мероприятие"}
          </span>
        </div>

        <div className={styles.panelMetaList}>
          <div className={styles.panelMetaRow}>
            <CalendarIcon />
            <span>{formatDate(event.startDate)}</span>
          </div>
          <div className={styles.panelMetaRow}>
            <ClockIcon />
            <span>в {formatTime(event.startDate)}</span>
          </div>
          <div className={styles.panelMetaRow}>
            <PinIcon />
            <span>{event.location}</span>
          </div>
        </div>

        <div className={styles.panelSection}>
          <h4 className={styles.sectionLabel}>Участники</h4>
          {max > 0 ? (
            <>
              <div className={styles.progressRow}>
                <div
                  className={styles.progressBar}
                  role="progressbar"
                  aria-valuenow={current}
                  aria-valuemin={0}
                  aria-valuemax={max}
                >
                  <div
                    className={styles.progressFill}
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <span className={styles.progressPercent}>
                  {progressPercent}%
                </span>
              </div>
              <p className={styles.progressText}>
                {current} из {max} участников ({progressPercent}%)
              </p>
            </>
          ) : (
            <p className={styles.progressText}>Количество мест не ограничено</p>
          )}
        </div>

        <div className={styles.panelSection}>
          <h4 className={styles.sectionLabel}>Ваша роль</h4>
          <div className={styles.roleRow}>
            <span className={styles.roleBadge}>
              <UserIcon />
              {ROLE_LABELS[role] || role}
              <ArrowIcon />
            </span>
            {event.userRegistration?.isCaptain && (
              <span className={styles.captainBadge}>Капитан</span>
            )}
          </div>
          {event.registeredAt && (
            <p className={styles.roleHint}>
              Регистрация: {formatDate(event.registeredAt)} в{" "}
              {formatTime(event.registeredAt)}
            </p>
          )}
          {event.teamName && (
            <p className={styles.roleHint}>Команда: {event.teamName}</p>
          )}
        </div>

        <div className={styles.panelSection}>
          <h4 className={styles.sectionLabel}>Описание</h4>
          {isDetailsLoading ? (
            <p className={styles.panelTextMuted}>Загружаем описание…</p>
          ) : (
            <p className={styles.panelText}>{description}</p>
          )}
        </div>

        <div className={styles.panelFooter}>
          <span className={styles.categoryBadge}>
            {event.eventType === "sport" ? "Спорт" : "Мероприятие"}
          </span>
          <div className={styles.panelActions}>
            {!finished && !cancelled && (
              <button
                type="button"
                className={styles.unsubscribeBtn}
                onClick={() => onOpenDetails("unsubscribe", event.id)}
              >
                Отписаться
              </button>
            )}
            <button
              type="button"
              className={styles.detailsBtn}
              onClick={() => onOpenDetails("navigate", event.id)}
            >
              Подробнее
              <ArrowIcon />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ========================================
   Страница «Мои мероприятия»
======================================== */
function MyEvents() {
  const navigate = useNavigate();

  const fetchMyEvents = useEventStore((state) => state.fetchMyEvents);
  const fetchEventDetails = useEventStore(
    (state) => state.fetchEventDetailsOnly,
  );
  const unsubscribeFromEvent = useEventStore(
    (state) => state.unsubscribeFromEvent,
  );
  const events = useEvents();
  const loading = useEventLoading();
  const error = useEventError();

  const [filter, setFilter] = useState("all");
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [isDetailsLoading, setIsDetailsLoading] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [isUnsubscribing, setIsUnsubscribing] = useState(false);

  const loadedDetailsRef = useRef(new Set());

  /* Мобильный вид (< 1100px) — панель деталей открывается шторкой снизу */
  const [isMobileView, setIsMobileView] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 1099px)").matches,
  );

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1099px)");
    const handler = (e) => setIsMobileView(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  /* Загрузка списка моих мероприятий */
  useEffect(() => {
    const loadMyEvents = async () => {
      try {
        // Если токена нет — сначала рефреш, потом запрос данных
        await checkAuthAndRefresh();
        await fetchMyEvents();
      } catch (err) {
        logError("Failed to load my events:", err);
      }
    };
    loadMyEvents();
  }, [fetchMyEvents]);

  /* Только зарегистрированные (страховка, если стор заполняла другая страница) */
  const myEvents = useMemo(
    () => events.filter((e) => e.isRegistered || e.userRegistration),
    [events],
  );

  const activeEvents = useMemo(
    () => myEvents.filter((e) => !isFinished(e) && !isCancelled(e)),
    [myEvents],
  );
  const completedEvents = useMemo(
    () => myEvents.filter((e) => isFinished(e) || isCancelled(e)),
    [myEvents],
  );

  const counts = {
    active: activeEvents.length,
    completed: completedEvents.length,
    all: myEvents.length,
  };

  const filteredEvents = useMemo(() => {
    const byDateAsc = (a, b) => new Date(a.startDate) - new Date(b.startDate);
    const byDateDesc = (a, b) => new Date(b.startDate) - new Date(a.startDate);

    if (filter === "active") {
      return [...activeEvents].sort(byDateAsc);
    }
    if (filter === "completed") {
      return [...completedEvents].sort(byDateDesc);
    }
    return [...activeEvents]
      .sort(byDateAsc)
      .concat([...completedEvents].sort(byDateDesc));
  }, [filter, activeEvents, completedEvents]);

  const selectedEvent = useMemo(
    () => myEvents.find((e) => e.id === selectedId) || null,
    [myEvents, selectedId],
  );

  /* Выбор мероприятия + ленивая догрузка деталей (описание, счётчики) */
  const selectEvent = useCallback(
    async (event) => {
      setSelectedId(event.id);
      if (loadedDetailsRef.current.has(event.id)) return;
      loadedDetailsRef.current.add(event.id);
      try {
        setIsDetailsLoading(true);
        await fetchEventDetails(event.id);
      } catch (err) {
        logError("Ошибка загрузки деталей:", err);
      } finally {
        setIsDetailsLoading(false);
      }
    },
    [fetchEventDetails],
  );

  /* Синхронизация выбора: после загрузки и при смене фильтра на десктопе
     выбрано первое мероприятие списка (как в макете); если выбранное
     мероприятие исчезло из списка (отписка, смена фильтра) — выбор
     сбрасывается/переключается. */
  useEffect(() => {
    if (isMobileView) return;
    if (filteredEvents.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (
      selectedId === null ||
      !filteredEvents.some((e) => e.id === selectedId)
    ) {
      selectEvent(filteredEvents[0]);
    }
  }, [filteredEvents, selectedId, isMobileView, selectEvent]);

  /* Блокировка прокрутки фона под мобильной шторкой */
  useEffect(() => {
    if (isMobileView && selectedId !== null) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = prev;
      };
    }
    return undefined;
  }, [isMobileView, selectedId]);

  /* Esc закрывает мобильную шторку */
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && selectedId !== null && isMobileView) {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedId, isMobileView]);

  const [unsubscribeTargetId, setUnsubscribeTargetId] = useState(null);
  const [unsubscribeError, setUnsubscribeError] = useState(null);

  const handleUnsubscribeRequest = useCallback((eventId) => {
    setUnsubscribeTargetId(eventId);
    setUnsubscribeError(null);
    setShowConfirmDialog(true);
  }, []);

  /* Карточка вызывает onOpenDetails('unsubscribe'), панель — колбэк напрямую.
     Приводим оба пути к одному обработчику. */
  const handleOpenDetailsUnified = useCallback(
    (action, eventId) => {
      if (action === "navigate") {
        navigate(`/event/${eventId}`);
      } else if (action === "unsubscribe") {
        handleUnsubscribeRequest(eventId);
      }
    },
    [navigate, handleUnsubscribeRequest],
  );

  const handleConfirmUnsubscribe = useCallback(async () => {
    if (!unsubscribeTargetId) return;
    setIsUnsubscribing(true);
    try {
      await unsubscribeFromEvent(unsubscribeTargetId);
      loadedDetailsRef.current.delete(unsubscribeTargetId);
      setShowConfirmDialog(false);
      setUnsubscribeTargetId(null);
      if (selectedId === unsubscribeTargetId) {
        setSelectedId(null);
      }
      await fetchMyEvents();
    } catch (err) {
      logError("Ошибка при отписке:", err);
      setUnsubscribeError(
        "Не удалось отписаться. Попробуйте позже или повторите попытку.",
      );
    } finally {
      setIsUnsubscribing(false);
    }
  }, [unsubscribeTargetId, unsubscribeFromEvent, fetchMyEvents, selectedId]);

  const handleCancelUnsubscribe = useCallback(() => {
    setShowConfirmDialog(false);
    setUnsubscribeTargetId(null);
    setUnsubscribeError(null);
  }, []);

  /* ========================================
     Рендер состояний
  ======================================== */
  const renderListContent = () => {
    if (loading && myEvents.length === 0) {
      return (
        <div className={styles.skeletonWrap}>
          <EventsListSkeleton count={3} />
        </div>
      );
    }

    if (error) {
      return (
        <div className={styles.stateBlock}>
          <svg
            width="56"
            height="56"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
          </svg>
          <h3>Ошибка загрузки</h3>
          <p>{error}</p>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={fetchMyEvents}
          >
            Повторить
          </button>
        </div>
      );
    }

    if (myEvents.length === 0) {
      return (
        <div className={styles.stateBlock}>
          <svg
            width="72"
            height="72"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V9h14v10zM5 7V5h14v2H5zm7 9.5c1.38 0 2.5-1.12 2.5-2.5V11h-5v3c0 1.38 1.12 2.5 2.5 2.5z" />
          </svg>
          <h3>Пока нет мероприятий</h3>
          <p>Зарегистрируйтесь на мероприятие, чтобы оно появилось здесь</p>
          <button
            type="button"
            className={styles.primaryBtn}
            onClick={() => navigate("/events")}
          >
            Перейти к мероприятиям
          </button>
        </div>
      );
    }

    if (filteredEvents.length === 0) {
      const emptyTexts = {
        active:
          "Все ваши мероприятия уже завершились — найдите новые в разделе «Мероприятия»",
        completed: "Здесь появятся мероприятия, в которых вы участвовали",
        all: "Зарегистрируйтесь на мероприятие, чтобы оно появилось здесь",
      };
      return (
        <div className={styles.stateBlock}>
          <svg
            width="64"
            height="64"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V5h14v14zM7 10h2v7H7zm4-3h2v10h-2zm4 6h2v4h-2z" />
          </svg>
          <h3>
            {filter === "active"
              ? "Нет активных мероприятий"
              : "Нет завершённых мероприятий"}
          </h3>
          <p>{emptyTexts[filter]}</p>
          {filter !== "completed" && (
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={() => navigate("/events")}
            >
              Перейти к мероприятиям
            </button>
          )}
        </div>
      );
    }

    return (
      <div className={styles.eventsList}>
        {filteredEvents.map((event) => (
          <EventListItem
            key={event.id}
            event={event}
            isSelected={event.id === selectedId}
            onSelect={selectEvent}
            onOpenDetails={handleOpenDetailsUnified}
          />
        ))}
      </div>
    );
  };

  return (
    <section className={styles.page}>
      <h1 className={styles.pageTitle}>Мои мероприятия</h1>

      {/* Фильтр-бар: активные / завершённые / все + сворачивание списка */}
      <div className={styles.filterBar}>
        <div
          className={styles.filterTabs}
          role="tablist"
          aria-label="Фильтр мероприятий"
        >
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={filter === f.key}
              className={`${styles.filterTab} ${filter === f.key ? styles.filterTabActive : ""}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              <span className={styles.filterCount}>{counts[f.key]}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className={styles.collapseBtn}
          onClick={() => setIsCollapsed((v) => !v)}
          aria-expanded={!isCollapsed}
          aria-label={
            isCollapsed
              ? "Развернуть список мероприятий"
              : "Свернуть список мероприятий"
          }
        >
          <ChevronIcon rotated={isCollapsed} />
        </button>
      </div>

      {!isCollapsed && (
        <div
          className={
            myEvents.length === 0 ? styles.layoutSingle : styles.layout
          }
        >
          <div className={styles.listColumn}>{renderListContent()}</div>

          {myEvents.length > 0 && (
            <aside className={styles.detailColumn}>
              {selectedEvent ? (
                <DetailPanel
                  event={selectedEvent}
                  isDetailsLoading={isDetailsLoading}
                  onOpenDetails={handleOpenDetailsUnified}
                  onClose={() => setSelectedId(null)}
                />
              ) : (
                <div className={styles.panelPlaceholder}>
                  <svg
                    width="56"
                    height="56"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V9h14v10zM5 7V5h14v2H5zm7 9.5c1.38 0 2.5-1.12 2.5-2.5V11h-5v3c0 1.38 1.12 2.5 2.5 2.5z" />
                  </svg>
                  <h3>Выберите мероприятие</h3>
                  <p>Нажмите на карточку слева, чтобы увидеть подробности</p>
                </div>
              )}
            </aside>
          )}
        </div>
      )}

      {/* Подложка под мобильной шторкой */}
      {isMobileView && selectedEvent && !isCollapsed && (
        <div
          className={styles.backdrop}
          onClick={() => setSelectedId(null)}
          aria-hidden="true"
        />
      )}

      <ConfirmDialog
        isOpen={showConfirmDialog}
        title="Отписка от мероприятия"
        message={
          unsubscribeError ||
          "Вы уверены, что хотите отписаться от мероприятия?"
        }
        onConfirm={handleConfirmUnsubscribe}
        onCancel={handleCancelUnsubscribe}
        confirmText="Отписаться"
        cancelText="Остаться"
        isLoading={isUnsubscribing}
        destructive /* P0-1: отписка — потеря записи, кнопка D3 красная (§2.7) */
      />
    </section>
  );
}

export default MyEvents;
