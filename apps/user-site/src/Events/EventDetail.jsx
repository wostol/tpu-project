import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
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
// Редизайн v2: единый navy-плакат без цвета вида спорта.
import { eventCover } from "../lib/sportFallback";
import { imageUrl } from "../config";
// Аудит A6: человекочитаемые тексты ошибок вместо err.message.
import { friendlyError } from "../lib/apiErrors";

const calculateDuration = (start, end) => {
  if (!start || !end) return "";
  const diffMs = new Date(end) - new Date(start);
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const minutes = Math.round((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return minutes === 0 ? `${hours} ч.` : `${hours} ч. ${minutes} мин.`;
};

const pluralize = (count, one, few, many) => {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod100 >= 11 && mod100 <= 14) return many;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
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
  const [registrationSuccess, setRegistrationSuccess] = useState(false);
  const [registrationError, setRegistrationError] = useState(null);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [isCheckingRegistration, setIsCheckingRegistration] = useState(true);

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
    if (id) {
      fetchEventById(id);
    }
    return () => {
      clearSelectedEvent();
    };
  }, [id, fetchEventById, clearSelectedEvent]);

  const formatDate = (dateString) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("ru-RU", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  };

  /** «чт, 15 мая 2026» — формат фактовой панели. */
  const formatFactDate = (dateString) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("ru-RU", {
      weekday: "short",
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

  // Аудит P2: единый короткий формат даты для hero — «18 дек».
  const formatShortDate = (dateString) => {
    if (!dateString) return "";
    return new Date(dateString)
      .toLocaleDateString("ru-RU", { day: "numeric", month: "short" })
      .replace(/\.$/, "");
  };

  // Дедлайн у CTA: «16 декабря».
  const formatDeadlineLong = (dateString) => {
    if (!dateString) return "";
    return new Date(dateString).toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "long",
    });
  };

  const duration = useMemo(
    () => calculateDuration(event?.startDate, event?.endDate),
    [event?.startDate, event?.endDate],
  );

  // Мета-строка hero: «18 дек · 19:00 · 3 ч · Спорткомплекс…».
  const heroDuration = (event?.duration || duration || "")
    .replace("ч.", "ч")
    .trim();

  const calculateAvailableSpots = (type) => {
    if (!event) return 0;
    if (type === "participant") {
      const max = event.maxParticipants || 0;
      const current = event.currentParticipants || 0;
      return Math.max(0, max - current);
    }
    // B-009: без магического лимита для болельщиков.
    const MAX_FANS_FALLBACK = 1000;
    return Math.max(
      0,
      (event.maxFans ?? MAX_FANS_FALLBACK) - (event.currentFans || 0),
    );
  };

  const availableParticipants = calculateAvailableSpots("participant");
  // Р3 (логика записи): пользователь в активной команде события —
  // индивидуальная запись не нужна (бэкенд тоже отклонит с 409).
  const inTeam = Boolean(event?.myTeam);
  const canRegisterAsParticipant =
    availableParticipants > 0 && !event?.isRegistered && !inTeam;
  const canRegisterAsSpectator = !event?.isRegistered;

  // Мероприятие «прошло», когда оно началось, либо помечено завершённым/
  // отменённым. На таких событиях нет регистрации и команд — только
  // карточка итогов.
  const isPastEvent = useMemo(() => {
    if (!event) return false;
    if (event.status === "completed" || event.status === "cancelled")
      return true;
    return !!event.startDate && new Date(event.startDate) <= new Date();
  }, [event?.startDate, event?.status]);

  const rewardPoints =
    registrationType === "participant"
      ? (event?.participantPoints ?? 0)
      : (event?.fanPoints ?? 0);

  // Р3 (F-130): обложка + подпись конфигурации команд.
  const cover = useMemo(
    () => eventCover(event),
    [event?.coverUrl, event?.sport],
  );
  const teamConfigNote = useMemo(() => {
    const cfg = event?.teamConfig;
    if (!cfg || !cfg.allowTeams) return null;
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
    const teamsLimit = cfg.maxTeams ? `, лимит ${cfg.maxTeams} команд` : "";
    return `${size} в команде — ${source}${teamsLimit}`;
  }, [event?.teamConfig]);

  // Багфикс «перерисовывается вся страница»: статус записи — локальный,
  // событие перезагружается ТИХО (fetchEventById(id, true)). Ошибки
  // показываются инлайн в карточке записи (аудит A6 — через словарь).
  const handleRegister = async () => {
    if (!isAuthenticated) {
      // Маршрута /login нет (App.jsx использует /dev-login).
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
      setRegistrationError(
        friendlyError(err, "Не удалось записаться. Попробуйте ещё раз."),
      );
    } finally {
      setRegisterLoading(false);
    }
  };

  const [unregisterLoading, setUnregisterLoading] = useState(false);
  const handleUnregister = async () => {
    setUnregisterLoading(true);
    try {
      await apiRequest(`/events/${id}/unregister`, { method: "DELETE" });
      // Тихое обновление: без скелетона на всю страницу.
      await fetchEventById(id, true);
      setRegistrationSuccess(false);
      setRegistrationError(null);
    } catch (err) {
      setRegistrationError(
        friendlyError(err, "Не удалось отписаться. Попробуйте ещё раз."),
      );
    } finally {
      setUnregisterLoading(false);
    }
  };

  // Команды изменились — тихо перезагружаем событие, чтобы карточка
  // записи узнала про myTeam и isRegistered.
  const handleTeamsChanged = () => {
    fetchEventById(id, true);
  };

  if (eventLoading) {
    return <EventDetailSkeleton />;
  }

  if (error || !event) {
    return (
      <div className="event-detail">
        <div className="state-msg">
          <span className="state-msg__icon state-msg__icon--red">
            <svg
              width="28"
              height="28"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
            </svg>
          </span>
          <h3>Мероприятие не найдено</h3>
          <p>
            {error
              ? friendlyError(error, "Мероприятие недоступно.")
              : "Запрошенное мероприятие не существует или было удалено."}
          </p>
          <button
            type="button"
            className="state-btn state-btn--navy"
            onClick={() => navigate("/events")}
          >
            Вернуться к афише
          </button>
        </div>
      </div>
    );
  }

  // Мета-строка hero собирается один раз — пустые сегменты отбрасываются.
  const heroMeta = [
    formatShortDate(event?.startDate),
    formatTime(event?.startDate),
    heroDuration,
    event?.location,
  ]
    .filter(Boolean)
    .join(" · ");

  const timeRange =
    formatTime(event?.startDate) && formatTime(event?.endDate)
      ? `${formatTime(event.startDate)} – ${formatTime(event.endDate)}`
      : formatTime(event?.startDate);

  const roleLabel =
    event.userRegistration?.role === "fan" ? "болельщик" : "участник";

  // Условия роли — список в карточке регистрации.
  const perks =
    registrationType === "participant"
      ? [
          "Активное участие в мероприятии",
          `Начислим +${rewardPoints} баллов после отметки присутствия`,
          "Командное взаимодействие",
          "Спортивная форма обязательна",
        ]
      : [
          "Посещение в качестве зрителя",
          `Начислим +${rewardPoints} баллов за поддержку`,
          "Возможность фотографировать",
          "Бесплатное посещение",
        ];

  return (
    <div className="event-detail">
      {/* ── Hero: обложка/единый navy-плакат + scrim + заголовок ── */}
      <header className="detail-hero">
        {cover.type === "image" ? (
          <img src={imageUrl(cover.url)} alt="" className="detail-hero__img" />
        ) : (
          <div className="detail-hero__poster" aria-hidden="true">
            <img
              src={cover.icon ?? logo}
              alt=""
              className="detail-hero__glyph"
            />
          </div>
        )}
        <div className="detail-hero__scrim" aria-hidden="true" />
        <button
          type="button"
          onClick={() => navigate("/events")}
          className="detail-hero__back"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z" />
          </svg>
          К афише
        </button>
        <img
          src={logo}
          alt=""
          aria-hidden="true"
          className="detail-hero__emblem"
        />
        <div className="detail-hero__content">
          <span className="detail-hero__sport">
            {event.sport?.name ?? "Клубное мероприятие"}
          </span>
          <h1 className="detail-hero__title">{event.title}</h1>
          {heroMeta && <p className="detail-hero__meta">{heroMeta}</p>}
        </div>
      </header>

      <div className="detail-body">
        {/* ── Левая колонка: факты, описание, детали, контакты ── */}
        <div className="detail-main">
          {/* Фактовая панель 3×2: главные факты — за одну секунду,
              без скролла (аудит A9 вместо дампа пар «метка: значение»). */}
          <div className="facts">
            <div className="fact">
              <p className="fact__label">Дата</p>
              <p className="fact__value">{formatFactDate(event.startDate)}</p>
            </div>
            <div className="fact">
              <p className="fact__label">Время</p>
              <p className="fact__value">{timeRange}</p>
            </div>
            <div className="fact">
              <p className="fact__label">Место</p>
              <p className="fact__value">{event.location}</p>
            </div>
            <div className="fact">
              <p className="fact__label">Баллы</p>
              <p className="fact__value fact__value--points">
                +{event.participantPoints} участнику
                <small>+{event.fanPoints} болельщику</small>
              </p>
            </div>
            <div className="fact">
              <p className="fact__label">Уровень</p>
              <p className="fact__value">{event.level ?? "Не указан"}</p>
            </div>
          </div>

          {/* Аудит A7: полное описание (fullDescription), короткое
              осталось карточке афиши. */}
          <section className="detail-section">
            <h2 className="detail-section__title">О мероприятии</h2>
            <p>
              {event.fullDescription ||
                event.description ||
                "Описание отсутствует"}
            </p>
          </section>

          {/* Детали — dl-список с hairline-разделителями. */}
          <section className="detail-section">
            <h2 className="detail-section__title">Детали</h2>
            <dl className="spec">
              {event.sport?.name && (
                <div className="spec__row">
                  <dt>Вид спорта</dt>
                  <dd>{event.sport.name}</dd>
                </div>
              )}
              {event.format && (
                <div className="spec__row">
                  <dt>Формат</dt>
                  <dd>{event.format}</dd>
                </div>
              )}
              {event.rules && (
                <div className="spec__row">
                  <dt>Правила</dt>
                  <dd>{event.rules}</dd>
                </div>
              )}
              {event.requirements && (
                <div className="spec__row">
                  <dt>Требования</dt>
                  <dd>{event.requirements}</dd>
                </div>
              )}
              {event.equipment && (
                <div className="spec__row">
                  <dt>Оборудование</dt>
                  <dd>{event.equipment}</dd>
                </div>
              )}
            </dl>
          </section>

          {/* Контакты — пилюли-ссылки; секция скрыта, если контактов нет. */}
          {(event.contactEmail || event.contactPhone) && (
            <section className="detail-section">
              <h2 className="detail-section__title">Контакты организатора</h2>
              <div className="contacts">
                {event.contactEmail && (
                  <a
                    className="contact-link"
                    href={`mailto:${event.contactEmail}`}
                  >
                    <svg
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4V8l8 5 8-5v10zm-8-7L4 6h16l-8 5z" />
                    </svg>
                    {event.contactEmail}
                  </a>
                )}
                {event.contactPhone && (
                  <a
                    className="contact-link"
                    href={`tel:${event.contactPhone}`}
                  >
                    <svg
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
                    </svg>
                    {event.contactPhone}
                  </a>
                )}
              </div>
            </section>
          )}
        </div>

        {/* ── Правая колонка: sticky-регистрация + команды ── */}
        <aside className="reg" aria-label="Регистрация на мероприятие">
          <div className="reg__card">
            <h2 className="reg__title">
              {isPastEvent ? "Мероприятие" : "Регистрация"}
            </h2>

            {/* Аудит A8: скелетон вместо текста «Проверка статуса…» —
                карточка не прыгает по высоте. */}
            {isCheckingRegistration ? (
              <div className="reg-skeleton" aria-hidden="true">
                <div className="reg-skeleton__line reg-skeleton__line--seg" />
                <div className="reg-skeleton__line reg-skeleton__line--chip" />
                <div className="reg-skeleton__line" />
                <div className="reg-skeleton__line reg-skeleton__line--btn" />
              </div>
            ) : isPastEvent ? (
              <div className="reg-state">
                <span className="reg-state__icon reg-state__icon--gray">
                  <svg
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
                  </svg>
                </span>
                <h3>Мероприятие завершено</h3>
                <p>Регистрация закрыта.</p>
                {event?.isRegistered && (
                  <p className="reg-state__note">
                    Вы были записаны как <strong>{roleLabel}</strong>
                    {event.userRegistration?.registeredAt
                      ? ` · ${formatDate(event.userRegistration.registeredAt)}`
                      : ""}
                    .
                  </p>
                )}
                {event.userRegistration?.status === "attended" && (
                  <p className="reg-state__attended">
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                    </svg>
                    Посещение подтверждено — баллы начислены
                  </p>
                )}
                {/* Честный placeholder будущих итогов (аудит A4). */}
                <div className="reg-results">
                  Здесь появятся результаты, фотоотчёт и ссылки на мероприятие в
                  социальных сетях
                </div>
              </div>
            ) : event?.isRegistered ? (
              <div className="reg-state">
                <span className="reg-state__icon reg-state__icon--green">
                  <svg
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                  </svg>
                </span>
                <h3>Вы записаны</h3>
                <p>
                  Роль: {roleLabel}
                  {event.userRegistration?.registeredAt
                    ? ` · ${formatDate(event.userRegistration.registeredAt)}`
                    : ""}
                  . Баллы начислят после отметки присутствия.
                </p>
                <button
                  type="button"
                  className="reg-ghost-btn"
                  onClick={handleUnregister}
                  disabled={unregisterLoading}
                >
                  {unregisterLoading ? "Отписываем…" : "Отписаться"}
                </button>
              </div>
            ) : event?.myTeam ? (
              /* Р3: активная команда — индивидуальная запись не нужна. */
              <div className="reg-state">
                <span className="reg-state__icon reg-state__icon--amber">
                  <svg
                    width="28"
                    height="28"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
                  </svg>
                </span>
                <h3>
                  {event.myTeam.status === "approved"
                    ? `Вы в составе команды «${event.myTeam.name}»`
                    : `Заявка в «${event.myTeam.name}» на рассмотрении`}
                </h3>
                <p>
                  {event.myTeam.status === "approved"
                    ? "Состав подтверждён — вы записаны на мероприятие вместе с командой."
                    : "Капитан команды рассмотрит заявку. Если её отклонят, вы сможете записаться индивидуально."}
                </p>
                <p className="reg-state__note">
                  {event.myTeam.isCaptain && "Вы капитан этой команды. "}
                  Индивидуальная запись нужна игрокам без команды: из них
                  организаторы собирают составы на месте.
                </p>
              </div>
            ) : (
              <>
                {teamConfigNote && (
                  <p className="reg-team-note">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
                    </svg>
                    {teamConfigNote}
                  </p>
                )}

                {/* Сегмент «Участник / Болельщик»: остаток мест виден
                    прямо в кнопках, до выбора роли. */}
                <div
                  className="role-seg"
                  role="group"
                  aria-label="Роль на мероприятии"
                >
                  <button
                    type="button"
                    aria-pressed={registrationType === "participant"}
                    onClick={() => setRegistrationType("participant")}
                    disabled={!canRegisterAsParticipant}
                  >
                    Участник
                    <small>
                      {availableParticipants > 0
                        ? `осталось ${availableParticipants} ${pluralize(
                            availableParticipants,
                            "место",
                            "места",
                            "мест",
                          )}`
                        : "мест нет"}
                    </small>
                  </button>
                  <button
                    type="button"
                    aria-pressed={registrationType === "fan"}
                    onClick={() => setRegistrationType("fan")}
                    disabled={!canRegisterAsSpectator}
                  >
                    Болельщик
                    <small>вход свободный</small>
                  </button>
                </div>

                {/* Зелёная строка начисления — акцент системы. */}
                <span className="reg-points">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                  </svg>
                  +{rewardPoints} баллов{" "}
                  {registrationType === "participant"
                    ? "за участие"
                    : "болельщику"}
                </span>

                <ul className="reg-perks">
                  {perks.map((perk) => (
                    <li key={perk}>{perk}</li>
                  ))}
                </ul>

                {event.registrationDeadline && (
                  <p className="reg-deadline">
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      aria-hidden="true"
                    >
                      <path d="M9 11H7v2h2v-2zm4 0h-2v2h2v-2zm4 0h-2v2h2v-2zm2-7h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V9h14v11z" />
                    </svg>
                    Регистрация до{" "}
                    {formatDeadlineLong(event.registrationDeadline)}
                  </p>
                )}

                {/* Кнопка всегда называет действие (меняется вместе с
                    ролью) — единственный зелёный CTA на странице. */}
                <button
                  type="button"
                  className="reg-cta"
                  onClick={handleRegister}
                  disabled={!isAuthenticated || registerLoading}
                  title={
                    !isAuthenticated
                      ? "Необходимо войти в систему для регистрации"
                      : ""
                  }
                >
                  {registerLoading
                    ? "Записываем…"
                    : !isAuthenticated
                      ? "Войдите для записи"
                      : `Записаться как ${
                          registrationType === "participant"
                            ? "участник"
                            : "болельщик"
                        }`}
                </button>

                {event.registrationDeadline && (
                  <p className="reg-note">
                    Отписаться можно в любой момент до{" "}
                    {formatDeadlineLong(event.registrationDeadline)}
                  </p>
                )}

                {registrationSuccess && (
                  <div className="reg-message reg-message--ok" role="status">
                    Регистрация прошла успешно!
                  </div>
                )}
                {registrationError && (
                  <div className="reg-message reg-message--err" role="alert">
                    {registrationError}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Команды — только на будущих мероприятиях; после любого
              изменения состава событие тихо перезагружается. */}
          {!isPastEvent && (
            <TeamPanel eventId={event.id} onTeamsChanged={handleTeamsChanged} />
          )}
        </aside>
      </div>
    </div>
  );
};

export default EventDetail;
