import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, useParams } from "react-router-dom";
import useEventStore, {
  useSelectedEvent,
  useEventLoading,
  useEventError,
} from "./eventStore";
import { useIsAuthenticated } from "../auth/authStore";
import { useImageLoading } from "../hooks/useLoading";
import { EventDetailSkeleton } from "../components/ui/Skeleton";
import "./EventDetail.css";
import logo from "../image/lionsib.svg";
import { apiRequest } from "../auth/apiClient";
import TeamPanel from "./TeamPanel";
// Р3 (F-130, D2): фолбэк-обложка по виду спорта.
import { eventCover } from "../lib/sportFallback";
import { imageUrl } from "../config";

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

  const { loaded: logoLoaded } = useImageLoading([logo]);
  const [dataReady, setDataReady] = useState(false);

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
      setDataReady(true);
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
    // B-009: убран магический лимит 1000 для болельщиков. Если у события
    // есть maxFans — используем его, иначе константа-фолбэк.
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

  // Мероприятие «прошло», когда оно началось (та же логика, что вкладка
  // «Прошедшие» на EventsPage — по startDate), либо помечено завершённым/
  // отменённым админом. На таких событиях: нет регистрации, нет команд —
  // только карточка «Итоги» (в будущем — ссылки на соцсети и результаты).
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
  // событие перезагружается ТИХО (fetchEventById(id, true)) — обновляется
  // только блок регистрации, остальная страница не мигает скелетоном.
  // Ошибка (например, 409 «вы уже в команде») показывается ИНЛАЙН в
  // карточке записи, а не страницей «Мероприятие не найдено».
  const handleRegister = async () => {
    if (!isAuthenticated) {
      // Багфикс #1: маршрута /login нет (App.jsx использует /dev-login).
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
      setRegistrationError(err.message || "Ошибка при отписке");
    } finally {
      setUnregisterLoading(false);
    }
  };

  // Команды изменились (создание/вступление/выход/решение капитана) —
  // тихо перезагружаем событие, чтобы карточка записи узнала про myTeam
  // и isRegistered без перерисовки всей страницы.
  const handleTeamsChanged = () => {
    fetchEventById(id, true);
  };

  if (eventLoading) {
    return <EventDetailSkeleton />;
  }

  if (error || !event) {
    return (
      <div className="error-container">
        <button onClick={() => navigate("/events")} className="back-btn">
          ← Назад
        </button>
        <h2>Мероприятие не найдено</h2>
        <p>{error || "Запрошенное мероприятие не существует."}</p>
        <button onClick={() => navigate("/events")} className="back-btn">
          Вернуться к мероприятиям
        </button>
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

  return (
    <div className="event-detail">
      <div className="event-detail-container">
        {/* Аудит «Мероприятия» (P0): один hero вместо трёх шапок —
            обложка full-bleed со scrim; на scrim — ссылка «к афише»,
            чип спорта, H1 и мета-строка. Navy-полоса-дубль удалена,
            её работу делает scrim; эмблема — в правом углу scrim. */}
        <header className="event-hero">
          {cover.type === "image" ? (
            <img
              src={imageUrl(cover.url)}
              alt=""
              className="event-hero__media"
            />
          ) : (
            <div
              className="event-hero__media event-hero__media--poster"
              style={{
                background: `linear-gradient(135deg, ${cover.color} 0%, #04213f 100%)`,
              }}
            >
              <img
                src={cover.icon ?? logo}
                alt=""
                aria-hidden="true"
                className="event-hero__glyph"
              />
            </div>
          )}
          <div className="event-hero__scrim" aria-hidden="true" />
          <button
            type="button"
            onClick={() => navigate("/events")}
            className="event-hero__back"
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
            className="event-hero__emblem"
          />
          <div className="event-hero__content">
            <span className="event-hero__sport">
              {event.sport?.name ?? "Клубное мероприятие"}
            </span>
            <h1 className="event-hero__title">{event.title}</h1>
            {heroMeta && <p className="event-hero__meta">{heroMeta}</p>}
          </div>
        </header>
        <div className="event-detail-content">
          <div className="event-info">
            <div className="event-full-description">
              <h3>Описание мероприятия</h3>
              <p>{event.description || "Описание отсутствует"}</p>
            </div>
            <div className="event-details">
              <h3>Детали мероприятия</h3>
              <div className="details-grid">
                {event.sport?.name && (
                  <div className="detail-item">
                    <span className="detail-label">Вид спорта:</span>
                    <span className="detail-value">{event.sport.name}</span>
                  </div>
                )}
                {event.format && (
                  <div className="detail-item">
                    <span className="detail-label">Формат:</span>
                    <span className="detail-value">{event.format}</span>
                  </div>
                )}
                <div className="detail-item">
                  <span className="detail-label">Баллы за участие:</span>
                  <span className="detail-value">{rewardPoints} баллов</span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Уровень:</span>
                  <span className="detail-value">
                    {event.level ?? "Не указан"}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Стоимость:</span>
                  <span className="detail-value">
                    {event.price === 0 ? "Бесплатно" : `${event.price ?? 0} ₽`}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Требования:</span>
                  <span className="detail-value">
                    {event.requirements ?? "Не указаны"}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Правила:</span>
                  <span className="detail-value">
                    {event.rules ?? "Не указаны"}
                  </span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">Оборудование:</span>
                  <span className="detail-value">
                    {event.equipment ?? "Не требуется"}
                  </span>
                </div>
              </div>
            </div>
            <div className="event-contacts">
              <h3>Контакты организатора</h3>
              <div className="contacts-info">
                <a
                  href={
                    event.contactEmail ? `mailto:${event.contactEmail}` : "#"
                  }
                  className="contact-link"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                  >
                    <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 14H4V8l8 5 8-5v10zm-8-7L4 6h16l-8 5z" />
                  </svg>
                  {event.contactEmail || "Не указан"}
                </a>
                <a
                  href={event.contactPhone ? `tel:${event.contactPhone}` : "#"}
                  className="contact-link"
                >
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                  >
                    <path d="M6.62 10.79c1.44 2.83 3.76 5.14 6.59 6.59l2.2-2.2c.27-.27.67-.36 1.02-.24 1.12.37 2.33.57 3.57.57.55 0 1 .45 1 1V20c0 .55-.45 1-1 1-9.39 0-17-7.61-17-17 0-.55.45-1 1-1h3.5c.55 0 1 .45 1 1 0 1.25.2 2.45.57 3.57.11.35.03.74-.25 1.02l-2.2 2.2z" />
                  </svg>
                  {event.contactPhone || "Не указан"}
                </a>
              </div>
            </div>
          </div>
          <div className="event-registration">
            <div className="registration-card">
              <h3>{isPastEvent ? "Мероприятие" : "Регистрация"}</h3>
              {isCheckingRegistration ? (
                <div className="registration-success">
                  <p>Проверка статуса регистрации...</p>
                </div>
              ) : isPastEvent ? (
                <div className="registration-closed">
                  <svg
                    width="48"
                    height="48"
                    viewBox="0 0 24 24"
                    fill="#6c757d"
                  >
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
                  </svg>
                  <h4>Мероприятие завершено</h4>
                  <p>Регистрация закрыта</p>
                  {event?.isRegistered && (
                    <div className="registration-closed-role">
                      <p>
                        Вы были записаны как{" "}
                        <strong>
                          {event.userRegistration?.role === "fan"
                            ? "болельщик"
                            : "участник"}
                        </strong>
                      </p>
                      {event.userRegistration?.status === "attended" && (
                        <p className="attended-note">
                          Посещение подтверждено — баллы начислены
                        </p>
                      )}
                    </div>
                  )}
                  <div className="event-results">
                    <h4>Итоги мероприятия</h4>
                    <p>
                      Здесь появятся результаты, фотоотчёт и ссылки на
                      мероприятие в социальных сетях
                    </p>
                    {/* Зарезервировано под будущие поля: resultSummary, socialLinks */}
                  </div>
                </div>
              ) : event?.isRegistered ? (
                <div className="registration-success">
                  <svg
                    width="48"
                    height="48"
                    viewBox="0 0 24 24"
                    fill="#28a745"
                  >
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                  </svg>
                  <h4>Вы успешно зарегистрированы!</h4>
                  <p>
                    Роль:{" "}
                    {event.userRegistration?.role === "fan"
                      ? "Болельщик"
                      : "Участник"}
                  </p>
                  <p className="reg-date">
                    Дата регистрации:{" "}
                    {formatDate(event.userRegistration?.registeredAt)}
                  </p>
                  <button
                    onClick={handleUnregister}
                    className="back-btn"
                    disabled={unregisterLoading}
                    style={{ marginTop: 12 }}
                  >
                    {unregisterLoading
                      ? "Отписываем…"
                      : "Отписаться от мероприятия"}
                  </button>
                </div>
              ) : event?.myTeam ? (
                /* Р3 (логика записи): активная команда на событии —
                   индивидуальная запись не нужна. Бэкенд зеркально
                   отклоняет её (409). Регистрация остаётся для игроков
                   БЕЗ команды: из них организаторы собирают составы. */
                <div className="registration-team-status">
                  <svg
                    width="48"
                    height="48"
                    viewBox="0 0 24 24"
                    fill={
                      event.myTeam.status === "approved" ? "#28a745" : "#f0a500"
                    }
                  >
                    <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
                  </svg>
                  <h4>
                    {event.myTeam.status === "approved"
                      ? "Вы в составе команды"
                      : "Заявка в команду на рассмотрении"}
                  </h4>
                  <p className="team-name">
                    Команда: <strong>«{event.myTeam.name}»</strong>
                    {event.myTeam.isCaptain && " · вы капитан"}
                  </p>
                  <p className="team-note">
                    {event.myTeam.status === "approved"
                      ? "Состав подтверждён — вы записаны на мероприятие вместе с командой."
                      : "Капитан команды рассмотрит заявку. Если её отклонят, вы сможете записаться индивидуально."}
                  </p>
                  <p className="team-note team-note--muted">
                    Индивидуальная запись нужна игрокам без команды: из них
                    организаторы собирают составы на месте.
                  </p>
                </div>
              ) : (
                <>
                  {teamConfigNote && (
                    <p className="team-config-note">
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
                  <div className="registration-type">
                    <div className="type-options">
                      <button
                        className={`type-btn ${registrationType === "participant" ? "active" : ""}`}
                        onClick={() => setRegistrationType("participant")}
                        disabled={!canRegisterAsParticipant}
                      >
                        <svg
                          width="24"
                          height="24"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                        >
                          <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                        </svg>
                        <span>
                          Участник{" "}
                          {availableParticipants > 0 &&
                            `(${availableParticipants} ${pluralize(availableParticipants, "место", "места", "мест")})`}
                        </span>
                      </button>
                      <button
                        className={`type-btn ${registrationType === "fan" ? "active" : ""}`}
                        onClick={() => setRegistrationType("fan")}
                        disabled={!canRegisterAsSpectator}
                      >
                        <svg
                          width="24"
                          height="24"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                        >
                          <path d="M18 13v7H4V6h5.02c.05-.71.22-1.38.48-2H4c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-5l-2-2zM16 21H6v-1h10v1zm3.5-8.5L21 13l-7 7-4.5-4.5L10 14l3 3 5.5-5.5z" />
                        </svg>
                        <span>Болельщик</span>
                      </button>
                    </div>
                    <div className="type-info">
                      {registrationType === "participant" ? (
                        <>
                          <h4>Участие в мероприятии</h4>
                          <ul>
                            <li>Активное участие в игре</li>
                            <li>Получение {rewardPoints} баллов</li>
                            <li>Командное взаимодействие</li>
                            <li>Спортивная форма обязательна</li>
                          </ul>
                        </>
                      ) : (
                        <>
                          <h4>Наблюдение за мероприятием</h4>
                          <ul>
                            <li>Посещение в качестве зрителя</li>
                            <li>Поддержка участников</li>
                            <li>Возможность фотографировать</li>
                            <li>Бесплатное посещение</li>
                          </ul>
                        </>
                      )}
                    </div>
                  </div>
                  {/* Аудит P2: дедлайн регистрации рядом с CTA,
                      иконка — календарь (раньше стоял глобус). */}
                  {event.registrationDeadline && (
                    <p className="registration-deadline">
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
                  <button
                    onClick={handleRegister}
                    className={`register-btn ${!isAuthenticated ? "disabled-login" : ""}`}
                    disabled={!isAuthenticated || registerLoading}
                    title={
                      !isAuthenticated
                        ? "Необходимо войти в систему для регистрации"
                        : ""
                    }
                  >
                    {registerLoading
                      ? "Записываем…"
                      : isAuthenticated
                        ? "Записаться"
                        : "Войдите для записи"}
                  </button>
                  {registrationSuccess && (
                    <div className="success-message">
                      Регистрация прошла успешно!
                    </div>
                  )}
                  {registrationError && (
                    <div className="error-message">{registrationError}</div>
                  )}
                </>
              )}
            </div>
          </div>
          {/* Команды — только на будущих мероприятиях: на прошедших регистрация
              команд закрыта (бэкенд тоже отклоняет — доменная проверка).
              onTeamsChanged: после любого изменения состава тихо обновляем
              событие — карточка записи сразу видит myTeam/isRegistered. */}
          {!isPastEvent && (
            <TeamPanel eventId={event.id} onTeamsChanged={handleTeamsChanged} />
          )}
        </div>
      </div>
    </div>
  );
};

export default EventDetail;
