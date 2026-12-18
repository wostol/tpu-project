import React, {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
} from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import useEventStore, {
  useSelectedEvent,
  useEventLoading,
  useEventError,
} from "./eventStore";
import { useIsAuthenticated } from "../auth/authStore";
import { EventDetailSkeleton } from "../components/ui/Skeleton";
import "./EventDetail.css";
import logo from "../image/lionsib.svg";
import { apiRequest } from "../auth/apiClient";
import TeamPanel from "./TeamPanel";
import { eventCover } from "../lib/sportFallback";
import { imageUrl } from "../config";

/* ────────────────────────────────────────────────────────────────────────────
   ФИКС «TeamPanel не отображается».
   Причина: секции команд и низа страницы имели класс .reveal (opacity:0),
   а IntersectionObserver навешивался в useEffect с пустыми зависимостями.
   На первом монтировании компонент возвращает <EventDetailSkeleton/> (ранний
   return при загрузке), поэтому ref.current === null, эффект выходил и больше
   никогда не запускался. Когда событие догружалось, этаж команд рендерился,
   но оставался невидимым — отсюда огромная белая пустота под карточкой.
   Решение: reveal стал callback-ref (наблюдатель вешается в момент появления
   узла), а CSS сделан «видимым по умолчанию»: класс прячет элемент ТОЛЬКО
   после успешного армирования наблюдателя. Если IO недоступен, включён
   prefers-reduced-motion или узел уже во вьюпорте — контент виден сразу.
   ──────────────────────────────────────────────────────────────────────────── */

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

const calculateDuration = (start, end) => {
  if (!start || !end) return "";
  const diffMs = new Date(end) - new Date(start);
  if (diffMs <= 0) return "";
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const minutes = Math.round((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return minutes === 0 ? `${hours} ч` : `${hours} ч ${minutes} мин`;
};

const pluralize = (count, one, few, many) => {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
};

const formatDate = (dateString) => {
  if (!dateString) return "";
  return new Date(dateString).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

const formatTime = (dateString) => {
  if (!dateString) return "";
  return new Date(dateString).toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
};

const formatShortDate = (dateString) => {
  if (!dateString) return "";
  return new Date(dateString)
    .toLocaleDateString("ru-RU", { day: "numeric", month: "short" })
    .replace(/\.$/, "");
};

const formatDeadlineLong = (dateString) => {
  if (!dateString) return "";
  return new Date(dateString).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
  });
};

const deadlineState = (deadline, now) => {
  if (!deadline)
    return { closed: false, tone: "neutral", label: "Без дедлайна" };
  const left = new Date(deadline).getTime() - now;
  if (left <= 0)
    return { closed: true, tone: "closed", label: "Регистрация закрыта" };
  const hours = Math.floor(left / (1000 * 60 * 60));
  if (hours < 1) {
    const minutes = Math.max(1, Math.floor(left / (1000 * 60)));
    return {
      closed: false,
      tone: "urgent",
      label: `Осталось ${minutes} ${pluralize(minutes, "минута", "минуты", "минут")}`,
    };
  }
  if (hours < 24) {
    return {
      closed: false,
      tone: "urgent",
      label: `Осталось ${hours} ${pluralize(hours, "час", "часа", "часов")}`,
    };
  }
  const days = Math.floor(hours / 24);
  return {
    closed: false,
    tone: days <= 2 ? "soon" : "ok",
    label: `Осталось ${days} ${pluralize(days, "день", "дня", "дней")}`,
  };
};

/* Появление секций при скролле. Callback-ref: наблюдатель создаётся в момент
   монтирования узла (а не один раз на пустом ref), поэтому секции, которые
   появляются после загрузки события, всегда получают наблюдателя. */
const useReveal = () => {
  const ioRef = useRef(null);

  const detach = useCallback(() => {
    if (ioRef.current) {
      ioRef.current.disconnect();
      ioRef.current = null;
    }
  }, []);

  const setRef = useCallback(
    (node) => {
      detach();
      if (!node) return;

      const reduce =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (reduce || typeof IntersectionObserver === "undefined") {
        node.classList.add("is-visible");
        return;
      }

      const rect = node.getBoundingClientRect();
      const alreadyVisible =
        rect.top < (window.innerHeight || 0) && rect.bottom > 0;
      if (alreadyVisible) {
        node.classList.add("is-visible");
        return;
      }

      node.classList.add("reveal--armed");
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-visible");
              entry.target.classList.remove("reveal--armed");
              io.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.01 },
      );
      io.observe(node);
      ioRef.current = io;
    },
    [detach],
  );

  useEffect(() => detach, [detach]);
  return setRef;
};

const Icon = ({ name }) => {
  const paths = {
    back: "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z",
    calendar:
      "M9 11H7v2h2v-2zm4 0h-2v2h2v-2zm4 0h-2v2h2v-2zm2-7h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V9h14v11z",
    mail: "M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4V8l8 5 8-5v10zm-8-7L4 6h16l-8 5z",
    phone:
      "M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z",
    pin: "M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z",
    person:
      "M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z",
    eye: "M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zm0 12.5a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    team: "M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z",
    check:
      "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z",
    info: "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z",
    clock:
      "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z",
    star: "M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z",
    arrow: "M12 4l-1.41 1.41L16.17 11H4v2h12.17l-5.58 5.59L12 20l8-8z",
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className="ed-icon"
    >
      <path d={paths[name] || paths.info} />
    </svg>
  );
};

const EventDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const event = useSelectedEvent();
  const eventLoading = useEventLoading();
  const error = useEventError();
  const fetchEventById = useEventStore((state) => state.fetchEventById);
  const clearSelectedEvent = useEventStore((state) => state.clearSelectedEvent);
  const registerForEvent = useEventStore((state) => state.registerForEvent);
  const isAuthenticated = useIsAuthenticated();

  const [registrationType, setRegistrationType] = useState("participant");
  const [participationMode, setParticipationMode] = useState("solo");
  const [registrationSuccess, setRegistrationSuccess] = useState(false);
  const [registrationError, setRegistrationError] = useState(null);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [unregisterLoading, setUnregisterLoading] = useState(false);
  const [confirmUnregister, setConfirmUnregister] = useState(false);
  const [isCheckingRegistration, setIsCheckingRegistration] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [bridgeIntent, setBridgeIntent] = useState(null);
  const [teamsPulse, setTeamsPulse] = useState(false);
  const [similar, setSimilar] = useState([]);
  const [news, setNews] = useState([]);

  const teamsSectionRef = useRef(null);
  const pulseTimer = useRef(null);
  const teamsRevealRef = useReveal();
  const bottomRevealRef = useReveal();

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  useEffect(
    () => () => {
      if (pulseTimer.current) clearTimeout(pulseTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (
      event &&
      !eventLoading &&
      event.isRegistered !== undefined &&
      event.isRegistered !== null
    ) {
      if (event.isRegistered && event.userRegistration?.role) {
        setRegistrationType(
          event.userRegistration.role === "fan" ? "fan" : "participant",
        );
      }
      setIsCheckingRegistration(false);
    }
  }, [event?.isRegistered, event?.userRegistration?.role, eventLoading]);

  useEffect(() => {
    if (id) fetchEventById(id);
    return () => clearSelectedEvent();
  }, [id, fetchEventById, clearSelectedEvent]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const list = await apiRequest("/events", { method: "GET" });
        if (!alive || !Array.isArray(list)) return;
        const currentSport = event?.sport?.name;
        const upcoming = list.filter(
          (e) =>
            String(e.id) !== String(id) &&
            e.status !== "cancelled" &&
            e.status !== "completed" &&
            new Date(e.startDate).getTime() > Date.now(),
        );
        const sameSport = upcoming.filter(
          (e) => currentSport && e.sport?.name === currentSport,
        );
        setSimilar((sameSport.length ? sameSport : upcoming).slice(0, 3));
      } catch {
        if (alive) setSimilar([]);
      }
      try {
        const posts = await apiRequest("/news", { method: "GET" });
        if (alive && Array.isArray(posts)) setNews(posts.slice(0, 3));
      } catch {
        if (alive) setNews([]);
      }
    };
    if (event?.id) load();
    return () => {
      alive = false;
    };
  }, [event?.id, event?.sport?.name, id]);

  const duration = useMemo(
    () => calculateDuration(event?.startDate, event?.endDate),
    [event?.startDate, event?.endDate],
  );

  const heroDuration = (event?.duration || duration || "")
    .replace("ч.", "ч")
    .trim();

  const heroMeta = [
    formatShortDate(event?.startDate),
    formatTime(event?.startDate),
    heroDuration,
    event?.location,
  ]
    .filter(Boolean)
    .join(" · ");

  const maxParticipants = event?.maxParticipants || 0;
  const currentParticipants = event?.currentParticipants || 0;
  const availableParticipants = maxParticipants
    ? Math.max(0, maxParticipants - currentParticipants)
    : null;
  const occupancy =
    maxParticipants > 0
      ? Math.min(100, Math.round((currentParticipants / maxParticipants) * 100))
      : 0;

  const inTeam = Boolean(event?.myTeam);
  const teamConfig = event?.teamConfig || null;
  // Фолбэк на случай ответа без teamConfig: флаг может лежать на самом событии.
  const teamsAllowed = Boolean(teamConfig?.allowTeams ?? event?.allowTeams);

  const isPastEvent = useMemo(() => {
    if (!event) return false;
    if (event.status === "completed" || event.status === "cancelled")
      return true;
    return !!event.startDate && new Date(event.startDate).getTime() <= now;
  }, [event?.startDate, event?.status, now]);

  const deadline = useMemo(
    () => deadlineState(event?.registrationDeadline, now),
    [event?.registrationDeadline, now],
  );

  const registrationClosed = isPastEvent || deadline.closed;

  const msToStart = event?.startDate
    ? new Date(event.startDate).getTime() - now
    : Infinity;
  const canUnregister = !isPastEvent && msToStart >= TWO_HOURS_MS;

  const cover = useMemo(
    () => eventCover(event),
    [event?.coverUrl, event?.sport],
  );

  const teamConfigNote = useMemo(() => {
    if (!teamsAllowed) return null;
    const cfg = teamConfig || {};
    const size =
      cfg.minSize && cfg.maxSize
        ? cfg.minSize === cfg.maxSize
          ? `${cfg.minSize} чел.`
          : `${cfg.minSize}–${cfg.maxSize} чел.`
        : cfg.minSize || cfg.maxSize
          ? `от ${cfg.minSize ?? cfg.maxSize} чел.`
          : "состав уточняется";
    const source = cfg.overridden
      ? "установлено организатором"
      : "наследуется от вида спорта";
    const limit = cfg.maxTeams ? `, лимит ${cfg.maxTeams} команд` : "";
    return `${size} в команде — ${source}${limit}`;
  }, [teamConfig, teamsAllowed]);

  const scrollToTeams = useCallback((intent) => {
    setBridgeIntent({ type: intent, token: Date.now() });
    setTeamsPulse(true);
    if (pulseTimer.current) clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setTeamsPulse(false), 1500);
    requestAnimationFrame(() => {
      const el = teamsSectionRef.current;
      if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);

  const handleRegister = async () => {
    if (!isAuthenticated) {
      navigate("/dev-login");
      return;
    }
    try {
      setRegisterLoading(true);
      setRegistrationError(null);
      await registerForEvent(id, registrationType);
      setRegistrationSuccess(true);
      setTimeout(() => setRegistrationSuccess(false), 3000);
    } catch (err) {
      setRegistrationError(err.message || "Произошла ошибка при регистрации");
    } finally {
      setRegisterLoading(false);
    }
  };

  const handleUnregister = async () => {
    setUnregisterLoading(true);
    try {
      await apiRequest(`/events/${id}/unregister`, { method: "DELETE" });
      await fetchEventById(id, true);
      setRegistrationSuccess(false);
      setRegistrationError(null);
      setConfirmUnregister(false);
    } catch (err) {
      setRegistrationError(err.message || "Ошибка при отписке");
    } finally {
      setUnregisterLoading(false);
    }
  };

  const handleTeamsChanged = () => {
    fetchEventById(id, true);
  };

  if (eventLoading) return <EventDetailSkeleton />;

  if (error || !event) {
    return (
      <div className="event-detail">
        <div className="ed-notfound">
          <h2>Мероприятие не найдено</h2>
          <p>{error || "Запрошенное мероприятие не существует."}</p>
          <button
            onClick={() => navigate("/events")}
            className="ed-btn ed-btn--primary"
          >
            <Icon name="back" /> Вернуться к афише
          </button>
        </div>
      </div>
    );
  }

  const participationRows = [
    ["Вид спорта", event.sport?.name],
    ["Уровень", event.level],
    ["Требования", event.requirements],
    ["Оборудование", event.equipment],
  ].filter(([, v]) => Boolean(v));

  const formatRows = [
    ["Формат", event.format],
    ["Правила", event.rules],
    [
      "Баллы за участие",
      event.participantPoints ? `${event.participantPoints} баллов` : null,
    ],
    ["Баллы болельщику", event.fanPoints ? `${event.fanPoints} баллов` : null],
    ["Бонус капитана", teamsAllowed ? "+30 баллов" : null],
    ["Стоимость", event.price ? `${event.price} ₽` : "Бесплатно"],
  ].filter(([, v]) => Boolean(v));

  const organizerName =
    event.organizerName ||
    event.organizer?.fullName ||
    event.organizer?.name ||
    "Спортклуб ТПУ";

  const venueAddress = event.address || event.location || "";
  const mapHref = venueAddress
    ? `https://yandex.ru/maps/?text=${encodeURIComponent(`Томск, ${venueAddress}`)}`
    : null;

  let ctaDisabledReason = null;
  if (registrationClosed) ctaDisabledReason = "Регистрация закрыта";
  else if (registrationType === "participant" && availableParticipants === 0)
    ctaDisabledReason = "Свободных мест нет";

  const isTeamMode =
    registrationType === "participant" && participationMode !== "solo";
  const showTeamsFloor = !isPastEvent && teamsAllowed;

  return (
    <div className="event-detail">
      <div className="ed-shell">
        <header className="ed-hero">
          {cover.type === "image" ? (
            <img src={imageUrl(cover.url)} alt="" className="ed-hero__media" />
          ) : (
            <div
              className="ed-hero__media ed-hero__media--poster"
              style={{
                background: `linear-gradient(135deg, ${cover.color} 0%, #04213f 100%)`,
              }}
            >
              <img
                src={cover.icon ?? logo}
                alt=""
                aria-hidden="true"
                className="ed-hero__glyph"
              />
            </div>
          )}
          <div className="ed-hero__scrim" aria-hidden="true" />
          <button
            type="button"
            onClick={() => navigate("/events")}
            className="ed-hero__back"
          >
            <Icon name="back" /> К афише
          </button>
          <div className="ed-hero__content">
            <span className="ed-hero__sport">
              {event.sport?.name ?? "Клубное мероприятие"}
            </span>
            <h1 className="ed-hero__title">{event.title}</h1>
            {heroMeta && <p className="ed-hero__meta">{heroMeta}</p>}
          </div>
        </header>

        <div className="ed-facts" role="list">
          <div className="ed-fact" role="listitem">
            <span className="ed-fact__k">Баллы за участие</span>
            <span className="ed-fact__v ed-fact__v--points">
              +{event.participantPoints ?? 0}
            </span>
            {teamsAllowed && (
              <span className="ed-fact__note">капитану +30</span>
            )}
          </div>
          <div className="ed-fact" role="listitem">
            <span className="ed-fact__k">Стоимость</span>
            <span className="ed-fact__v">
              {event.price ? `${event.price} ₽` : "Бесплатно"}
            </span>
            <span className="ed-fact__note">оплата не требуется</span>
          </div>
          <div className="ed-fact" role="listitem">
            <span className="ed-fact__k">Регистрация до</span>
            <span className="ed-fact__v">
              {event.registrationDeadline
                ? formatDeadlineLong(event.registrationDeadline)
                : "без дедлайна"}
            </span>
            <span className={`ed-fact__note ed-tone--${deadline.tone}`}>
              {deadline.label}
            </span>
          </div>
          <div className="ed-fact" role="listitem">
            <span className="ed-fact__k">Места участников</span>
            <span className="ed-fact__v">
              {maxParticipants
                ? `${availableParticipants} из ${maxParticipants}`
                : "без лимита"}
            </span>
            {maxParticipants > 0 && (
              <span className="ed-bar" aria-hidden="true">
                <span
                  className="ed-bar__fill"
                  style={{ width: `${occupancy}%` }}
                />
              </span>
            )}
          </div>
        </div>

        <div className="ed-body">
          <div className="ed-main">
            <section className="ed-block">
              <h2 className="ed-h2">О событии</h2>
              <p className="ed-lead">
                {event.description || "Описание отсутствует"}
              </p>
              {event.fullDescription && (
                <p className="ed-text">{event.fullDescription}</p>
              )}
            </section>

            {(participationRows.length > 0 || formatRows.length > 0) && (
              <section className="ed-block">
                <h2 className="ed-h2">Что нужно знать</h2>
                <div className="ed-groups">
                  {participationRows.length > 0 && (
                    <div className="ed-group">
                      <h3 className="ed-group__title">
                        <Icon name="person" /> Участие
                      </h3>
                      <dl className="ed-dl">
                        {participationRows.map(([k, v]) => (
                          <div className="ed-dl__row" key={k}>
                            <dt>{k}</dt>
                            <dd>{v}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}
                  {formatRows.length > 0 && (
                    <div className="ed-group">
                      <h3 className="ed-group__title">
                        <Icon name="star" /> Формат и награда
                      </h3>
                      <dl className="ed-dl">
                        {formatRows.map(([k, v]) => (
                          <div className="ed-dl__row" key={k}>
                            <dt>{k}</dt>
                            <dd
                              className={
                                k.startsWith("Баллы") || k.startsWith("Бонус")
                                  ? "ed-dl--points"
                                  : ""
                              }
                            >
                              {v}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}
                </div>
              </section>
            )}

            <section className="ed-organizer">
              <span className="ed-organizer__label">Организатор</span>
              <span className="ed-organizer__name">{organizerName}</span>
              <span className="ed-organizer__links">
                {event.contactEmail && (
                  <a
                    href={`mailto:${event.contactEmail}`}
                    className="ed-iconlink"
                  >
                    <Icon name="mail" /> {event.contactEmail}
                  </a>
                )}
                {event.contactPhone && (
                  <a href={`tel:${event.contactPhone}`} className="ed-iconlink">
                    <Icon name="phone" /> {event.contactPhone}
                  </a>
                )}
              </span>
            </section>
          </div>

          <aside className="ed-side">
            <div className="ed-reg">
              <h2 className="ed-reg__title">
                {isPastEvent ? "Мероприятие" : "Регистрация"}
              </h2>

              {isCheckingRegistration ? (
                <div className="ed-reg__checking">
                  Проверка статуса регистрации…
                </div>
              ) : isPastEvent ? (
                <div className="ed-state ed-state--closed">
                  <Icon name="clock" />
                  <h3>Мероприятие завершено</h3>
                  <p>Регистрация закрыта</p>
                  {event.isRegistered && (
                    <div className="ed-state__sub">
                      <p>
                        Вы были записаны как{" "}
                        <strong>
                          {event.userRegistration?.role === "fan"
                            ? "болельщик"
                            : "участник"}
                        </strong>
                      </p>
                      {event.userRegistration?.status === "attended" && (
                        <p className="ed-state__ok">
                          Посещение подтверждено — баллы начислены
                        </p>
                      )}
                    </div>
                  )}
                  <div className="ed-results">
                    <h4>Итоги мероприятия</h4>
                    {event.resultSummary ? (
                      <p>{event.resultSummary}</p>
                    ) : (
                      <p>
                        Итоги и фотоотчёт ещё не опубликованы организатором.
                      </p>
                    )}
                  </div>
                </div>
              ) : event.myTeam ? (
                <div
                  className={`ed-state ed-state--team ed-state--${event.myTeam.status}`}
                >
                  <Icon name="team" />
                  <h3>
                    {event.myTeam.status === "approved"
                      ? "Вы в составе команды"
                      : "Заявка в команду на рассмотрении"}
                  </h3>
                  <p className="ed-state__team">
                    Команда: <strong>«{event.myTeam.name}»</strong>
                    {event.myTeam.isCaptain && " · вы капитан"}
                  </p>
                  <p className="ed-state__note">
                    {event.myTeam.status === "approved"
                      ? "Состав подтверждён — вы записаны на мероприятие вместе с командой."
                      : "Капитан рассмотрит заявку. Если её отклонят, вы сможете записаться индивидуально."}
                  </p>
                  {showTeamsFloor && (
                    <button
                      type="button"
                      className="ed-btn ed-btn--ghost ed-btn--block"
                      onClick={() => scrollToTeams("join")}
                    >
                      {event.myTeam.status === "approved"
                        ? "Открыть мою команду"
                        : "Открыть заявку"}
                      <Icon name="arrow" />
                    </button>
                  )}
                </div>
              ) : event.isRegistered ? (
                <div className="ed-state ed-state--success">
                  <Icon name="check" />
                  <h3>Вы записаны</h3>
                  <p>
                    Роль:{" "}
                    <strong>
                      {event.userRegistration?.role === "fan"
                        ? "Болельщик"
                        : "Участник"}
                    </strong>
                  </p>
                  {event.userRegistration?.registeredAt && (
                    <p className="ed-state__date">
                      Дата записи:{" "}
                      {formatDate(event.userRegistration.registeredAt)}
                    </p>
                  )}
                  {confirmUnregister ? (
                    <div className="ed-confirm">
                      <p>Отменить запись? Баллы за участие не начислятся.</p>
                      <div className="ed-confirm__row">
                        <button
                          type="button"
                          className="ed-btn ed-btn--danger"
                          onClick={handleUnregister}
                          disabled={unregisterLoading}
                        >
                          {unregisterLoading ? "Отписываем…" : "Да, отменить"}
                        </button>
                        <button
                          type="button"
                          className="ed-btn ed-btn--ghost"
                          onClick={() => setConfirmUnregister(false)}
                          disabled={unregisterLoading}
                        >
                          Оставить
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="ed-btn ed-btn--ghost ed-btn--block"
                        onClick={() => setConfirmUnregister(true)}
                        disabled={!canUnregister}
                      >
                        Отменить запись
                      </button>
                      <p className="ed-reg__rule">
                        {canUnregister
                          ? "Отмена возможна не позднее чем за 2 часа до начала."
                          : "Отмена недоступна: до начала меньше 2 часов."}
                      </p>
                    </>
                  )}
                  {registrationError && (
                    <div className="ed-alert ed-alert--error">
                      {registrationError}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {teamConfigNote && (
                    <p className="ed-confignote">
                      <Icon name="info" /> {teamConfigNote}
                    </p>
                  )}

                  <div
                    className="ed-roles"
                    role="radiogroup"
                    aria-label="Роль участия"
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={registrationType === "participant"}
                      className={`ed-role ${registrationType === "participant" ? "is-active" : ""}`}
                      onClick={() => setRegistrationType("participant")}
                      disabled={availableParticipants === 0}
                    >
                      <Icon name="person" />
                      <span className="ed-role__body">
                        <span className="ed-role__name">Участник</span>
                        <span className="ed-role__meta">
                          {maxParticipants
                            ? `${availableParticipants} ${pluralize(availableParticipants, "место", "места", "мест")} · +${event.participantPoints ?? 0} баллов`
                            : `без лимита · +${event.participantPoints ?? 0} баллов`}
                        </span>
                        {maxParticipants > 0 && (
                          <span
                            className="ed-bar ed-bar--thin"
                            aria-hidden="true"
                          >
                            <span
                              className="ed-bar__fill"
                              style={{ width: `${occupancy}%` }}
                            />
                          </span>
                        )}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="radio"
                      aria-checked={registrationType === "fan"}
                      className={`ed-role ${registrationType === "fan" ? "is-active" : ""}`}
                      onClick={() => setRegistrationType("fan")}
                    >
                      <Icon name="eye" />
                      <span className="ed-role__body">
                        <span className="ed-role__name">Болельщик</span>
                        <span className="ed-role__meta">
                          без лимита · +{event.fanPoints ?? 0} баллов
                        </span>
                      </span>
                    </button>
                  </div>

                  {registrationType === "participant" && showTeamsFloor && (
                    <div className="ed-bridge">
                      <span className="ed-bridge__label">Как участвуете</span>
                      <div
                        className="ed-bridge__opts"
                        role="radiogroup"
                        aria-label="Способ участия"
                      >
                        {[
                          {
                            key: "solo",
                            label: "Индивидуально",
                            note: "состав соберут на месте",
                          },
                          {
                            key: "join",
                            label: "Вступить в команду",
                            note: "заявка капитану",
                          },
                          {
                            key: "create",
                            label: "Создать команду",
                            note: "+30 капитану",
                            chip: true,
                          },
                        ].map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            role="radio"
                            aria-checked={participationMode === opt.key}
                            className={`ed-bridge__opt ${participationMode === opt.key ? "is-active" : ""}`}
                            onClick={() => setParticipationMode(opt.key)}
                          >
                            <span className="ed-bridge__optname">
                              {opt.label}
                              {opt.chip && (
                                <span className="ed-chip ed-chip--gold">
                                  +30
                                </span>
                              )}
                            </span>
                            <span className="ed-bridge__optnote">
                              {opt.note}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="ed-terms">
                    <h4>
                      {registrationType === "participant"
                        ? "Участие в мероприятии"
                        : "Наблюдение за мероприятием"}
                    </h4>
                    <ul>
                      {registrationType === "participant" ? (
                        <>
                          <li>Активное участие в игре</li>
                          <li>
                            Получение {event.participantPoints ?? 0} баллов
                          </li>
                          <li>
                            {isTeamMode
                              ? "Запись вместе с командой после одобрения капитана"
                              : "Командное взаимодействие — состав соберут на месте"}
                          </li>
                          <li>Спортивная форма обязательна</li>
                        </>
                      ) : (
                        <>
                          <li>Посещение в качестве зрителя</li>
                          <li>Получение {event.fanPoints ?? 0} баллов</li>
                          <li>Поддержка участников и фото со трибун</li>
                          <li>Без лимита мест</li>
                        </>
                      )}
                    </ul>
                  </div>

                  {event.registrationDeadline && (
                    <p className={`ed-deadline ed-tone--${deadline.tone}`}>
                      <Icon name="calendar" />
                      <span>
                        Регистрация до{" "}
                        {formatDeadlineLong(event.registrationDeadline)}
                        <em>{deadline.label}</em>
                      </span>
                    </p>
                  )}

                  {isTeamMode && showTeamsFloor ? (
                    <>
                      <button
                        type="button"
                        className="ed-btn ed-btn--primary ed-btn--block"
                        onClick={() => scrollToTeams(participationMode)}
                        disabled={registrationClosed}
                      >
                        {participationMode === "create"
                          ? "Создать команду"
                          : "Выбрать команду"}
                        <Icon name="arrow" />
                      </button>
                      <p className="ed-reg__rule">
                        {participationMode === "create"
                          ? "Капитан записывается на событие автоматически и получает +30 баллов."
                          : "После одобрения капитаном вы будете записаны на событие вместе с командой."}
                      </p>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="ed-btn ed-btn--primary ed-btn--block"
                      onClick={handleRegister}
                      disabled={Boolean(ctaDisabledReason) || registerLoading}
                    >
                      {registerLoading
                        ? "Записываем…"
                        : ctaDisabledReason
                          ? ctaDisabledReason
                          : isAuthenticated
                            ? "Записаться"
                            : "Войти и записаться"}
                    </button>
                  )}

                  {!isAuthenticated && !ctaDisabledReason && (
                    <p className="ed-reg__rule">
                      Для записи нужен вход через ТПУ.
                    </p>
                  )}

                  {registrationSuccess && (
                    <div className="ed-alert ed-alert--ok">
                      Регистрация прошла успешно!
                    </div>
                  )}
                  {registrationError && (
                    <div className="ed-alert ed-alert--error">
                      {registrationError}
                    </div>
                  )}
                </>
              )}
            </div>
          </aside>
        </div>

        {showTeamsFloor && (
          <div
            className={`ed-teamsfloor reveal${teamsPulse ? " is-targeted" : ""}`}
            ref={teamsRevealRef}
          >
            <div ref={teamsSectionRef} className="ed-teamsfloor__anchor" />
            <TeamPanel
              eventId={event.id}
              teamConfig={teamConfig}
              onTeamsChanged={handleTeamsChanged}
              bridgeIntent={bridgeIntent}
            />
          </div>
        )}

        <div className="ed-bottom reveal" ref={bottomRevealRef}>
          {venueAddress && (
            <section className="ed-venue">
              <div className="ed-venue__body">
                <span className="ed-venue__k">
                  <Icon name="pin" /> Площадка
                </span>
                <strong className="ed-venue__name">{event.location}</strong>
                <span className="ed-venue__addr">{venueAddress}</span>
              </div>
              {mapHref && (
                <a
                  className="ed-btn ed-btn--ghost"
                  href={mapHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Открыть в Яндекс.Картах <Icon name="arrow" />
                </a>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

export default EventDetail;
