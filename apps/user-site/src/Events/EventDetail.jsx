import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate, useParams } from "react-router-dom";
import useEventStore, {
  useSelectedEvent,
  useEventLoading,
  useEventError,
} from "./eventStore";
import { useIsAuthenticated } from "../auth/authStore";
import { EventDetailSkeleton } from "../components/ui/Skeleton";
import {
  ToastContainer,
  useNotifications,
} from "../components/ui/Notification";
import "./EventDetail.css";
import TeamPanel from "./TeamPanel";
import RegistrationCard from "./RegistrationCard";
import teamsStore from "./teamsStore";
// Редизайн v2: единый navy-плакат без цвета вида спорта.
import { eventCover } from "../lib/sportFallback";
import { imageUrl } from "../config";
// Аудит A6: человекочитаемые тексты ошибок вместо err.message.
import { friendlyError } from "../lib/apiErrors";
// GSAP: одна срежиссированная входная последовательность (§5: ≤500ms,
// reduced-motion — выключена), дальше — только CSS-переходы состояний.
import gsap from "gsap";

const calculateDuration = (start, end) => {
  if (!start || !end) return "";
  const diffMs = new Date(end) - new Date(start);
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const minutes = Math.round((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  return minutes === 0 ? `${hours} ч.` : `${hours} ч. ${minutes} мин.`;
};

const EventDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const event = useSelectedEvent();
  const eventLoading = useEventLoading();
  const error = useEventError();

  const fetchEventById = useEventStore((state) => state.fetchEventById);
  const clearSelectedEvent = useEventStore((state) => state.clearSelectedEvent);

  const isAuthenticated = useIsAuthenticated();
  const { notifications, addNotification, removeNotification } =
    useNotifications();

  // Мост рельса → секцию #teams: открыть модалку создания/управления
  // командой (модалки живут в TeamPanel — рядом с данными).
  const [bridgeIntent, setBridgeIntent] = useState(null);

  const rootRef = useRef(null);

  useEffect(() => {
    if (id) {
      fetchEventById(id);
    }
    return () => {
      clearSelectedEvent();
      teamsStore.getState().reset();
    };
  }, [id, fetchEventById, clearSelectedEvent]);

  // Команды грузим вместе с событием: список нужен И рельсе (select
  // «С командой»), И секции #teams — один источник, один fetch.
  useEffect(() => {
    if (event?.id && event.teamConfig?.allowTeams) {
      teamsStore.getState().fetchTeams(event.id);
    }
  }, [event?.id, event?.teamConfig?.allowTeams]);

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

  const duration = useMemo(
    () => calculateDuration(event?.startDate, event?.endDate),
    [event?.startDate, event?.endDate],
  );

  // Мета-строка hero: «18 дек · 19:00 · 3 ч · Спорткомплекс…».
  const heroDuration = (event?.duration || duration || "")
    .replace("ч.", "ч")
    .trim();

  // Мероприятие «прошло», когда оно началось, либо помечено завершённым/
  // отменённым. На таких событиях нет регистрации и команд.
  const isPastEvent = useMemo(() => {
    if (!event) return false;
    if (event.status === "completed" || event.status === "cancelled")
      return true;
    return !!event.startDate && new Date(event.startDate) <= new Date();
  }, [event?.startDate, event?.status]);

  // Правила края (§7 ТЗ): запись/команды закрываются в дедлайн регистрации.
  const registrationClosed = useMemo(() => {
    if (!event?.registrationDeadline) return false;
    return new Date(event.registrationDeadline) <= new Date();
  }, [event?.registrationDeadline]);

  // Р3 (F-130): обложка + факт «Формат участия» (6-я ячейка панели фактов).
  const cover = useMemo(
    () => eventCover(event),
    [event?.coverUrl, event?.sport],
  );

  const formatFact = useMemo(() => {
    const cfg = event?.teamConfig;
    if (!cfg || !cfg.allowTeams) return "Индивидуальный";
    const size =
      cfg.minSize && cfg.maxSize
        ? cfg.minSize === cfg.maxSize
          ? `${cfg.minSize} чел.`
          : `${cfg.minSize}–${cfg.maxSize} чел.`
        : "";
    return size ? `Командный · ${size}` : "Командный";
  }, [event?.teamConfig]);

  // «О мероприятии»: лид ≤52ch + абзацы ≤65ch (§3 DESIGN v2).
  const aboutParagraphs = useMemo(() => {
    const raw =
      event?.fullDescription || event?.description || "Описание отсутствует";
    return String(raw)
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
  }, [event?.fullDescription, event?.description]);

  // GSAP: входная последовательность страницы. Только transform/opacity,
  // stagger 40–80ms, суммарно ≤500ms; при reduced-motion не запускается.
  useLayoutEffect(() => {
    if (!event || eventLoading) return undefined;
    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(".detail-hero__content > *", {
          autoAlpha: 0,
          y: 12,
          duration: 0.4,
          stagger: 0.06,
          ease: "power2.out",
          clearProps: "all",
        });
        gsap.from(".fact", {
          autoAlpha: 0,
          y: 14,
          duration: 0.4,
          stagger: 0.05,
          ease: "power2.out",
          clearProps: "all",
        });
        gsap.from(".detail-section", {
          autoAlpha: 0,
          y: 16,
          duration: 0.45,
          stagger: 0.08,
          ease: "power2.out",
          clearProps: "all",
        });
        gsap.from(".reg-card", {
          autoAlpha: 0,
          y: 18,
          duration: 0.5,
          delay: 0.08,
          ease: "power2.out",
          clearProps: "all",
        });
      });
    }, rootRef);
    return () => ctx.revert();
  }, [event?.id, eventLoading]);

  // Команды изменились — тихо перезагружаем событие (myTeam, isRegistered),
  // чтобы статус-панель рельсы узнала правду без скелетона на всю страницу.
  const handleTeamsChanged = () => {
    fetchEventById(id, true);
  };

  const notify = (title, message, opts) =>
    addNotification(title, message, opts);

  if (eventLoading) {
    return <EventDetailSkeleton />;
  }

  if (error || !event) {
    return (
      <div className="event-detail">
        <div className="state-msg">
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
        <ToastContainer
          notifications={notifications}
          onClose={removeNotification}
        />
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

  const allowTeams = Boolean(event.teamConfig?.allowTeams);
  const showTeams = allowTeams && !isPastEvent;

  // Sticky-панель телефона (§6 ТЗ): баллы + «Записаться», скроллит к карточке.
  const mobileBarVisible =
    !isPastEvent &&
    !registrationClosed &&
    !event?.isRegistered &&
    !event?.myTeam;

  return (
    <div className="event-detail" ref={rootRef}>
      {/* ── Hero: обложка / единый navy-плакат + scrim + заголовок.
             Эмблема-лев убрана (ревью 21.12): она дублировала брендинг
             шапки и мешала заголовку; плакат теперь держит композицию
             один — герб вида спорта по центру-справа, без обрезки. ── */}
      <header className="detail-hero">
        {cover.type === "image" ? (
          <img src={imageUrl(cover.url)} alt="" className="detail-hero__img" />
        ) : (
          <div className="detail-hero__poster" aria-hidden="true">
            {cover.icon && (
              <img src={cover.icon} alt="" className="detail-hero__glyph" />
            )}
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
        <div className="detail-hero__content">
          <span className="detail-hero__sport">
            {event.sport?.name ?? "Клубное мероприятие"}
          </span>
          <h1 className="detail-hero__title">{event.title}</h1>
          {heroMeta && <p className="detail-hero__meta">{heroMeta}</p>}
        </div>
      </header>

      <div className="detail-body">
        {/* ── Правая рельса (sticky): единственный блок — карточка
               «Регистрация». В DOM идёт первой: на телефоне карточка
               встаёт сразу после hero (порядок §6 ТЗ), на десктопе
               грид уводит её во вторую колонку. ── */}
        <aside className="detail-rail" aria-label="Регистрация на мероприятие">
          <RegistrationCard
            event={event}
            isAuthenticated={isAuthenticated}
            isPastEvent={isPastEvent}
            registrationClosed={registrationClosed}
            notify={notify}
            onBridge={setBridgeIntent}
          />
        </aside>

        {/* ── Основная колонка: факты → о мероприятии → команды (#teams)
               → детали → контакты (порядок §1 ТЗ) ── */}
        <div className="detail-main">
          {/* Фактовая панель 3×2: главные факты — за одну секунду, без
              скролла (аудит A9). Пустой серой ячейки нет: шестая клетка —
              формат участия, его же читает рельса. */}
          <div className="facts" role="list" aria-label="Основные факты">
            <div className="fact" role="listitem">
              <p className="fact__label">Дата</p>
              <p className="fact__value">{formatFactDate(event.startDate)}</p>
            </div>
            <div className="fact" role="listitem">
              <p className="fact__label">Время</p>
              <p className="fact__value fact__value--num">{timeRange}</p>
            </div>
            <div className="fact" role="listitem">
              <p className="fact__label">Место</p>
              <p className="fact__value" title={event.location}>
                {event.location}
              </p>
            </div>
            <div className="fact" role="listitem">
              <p className="fact__label">Баллы</p>
              <p className="fact__value fact__value--num">
                +{event.participantPoints} участнику
                {event.fanPoints > 0 && (
                  <small>+{event.fanPoints} болельщику</small>
                )}
              </p>
            </div>
            <div className="fact" role="listitem">
              <p className="fact__label">Уровень</p>
              <p className="fact__value">{event.level || "Не указан"}</p>
            </div>
            <div className="fact" role="listitem">
              <p className="fact__label">Формат участия</p>
              <p className="fact__value">{formatFact}</p>
            </div>
          </div>

          {/* О мероприятии: лид ≤52ch + абзацы ≤65ch (DESIGN v2 §3). */}
          <section className="detail-section">
            <h2 className="detail-section__title">О мероприятии</h2>
            <div className="about">
              <p className="about__lead">{aboutParagraphs[0]}</p>
              {aboutParagraphs.slice(1).map((p, i) => (
                <p key={i} className="about__text">
                  {p}
                </p>
              ))}
            </div>
          </section>

          {/* Команды и составы — полноширинная секция основной колонки,
              якорь #teams (§1 ТЗ): ростер-чипы и действия не помещаются
              в рельсу 360px, это вторичный поток после конверсии. */}
          {showTeams && (
            <TeamPanel
              eventId={event.id}
              teamConfig={event.teamConfig}
              registrationClosed={registrationClosed}
              isRegistered={Boolean(event.isRegistered)}
              sportName={event.sport?.name ?? ""}
              notify={notify}
              onTeamsChanged={handleTeamsChanged}
              bridgeIntent={bridgeIntent}
              onBridgeHandled={() => setBridgeIntent(null)}
            />
          )}

          {/* Детали — dl-справочник с hairline-разделителями. */}
          <section className="detail-section">
            <h2 className="detail-section__title">Детали</h2>
            <dl className="spec">
              {event.sport?.name && (
                <div className="spec__row">
                  <dt>Вид спорта</dt>
                  <dd>{event.sport.name}</dd>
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

          {/* Контакты — чипы-ссылки; секция скрыта, если контактов нет. */}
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
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      aria-hidden="true"
                    >
                      <rect x="3" y="5" width="18" height="14" rx="2" />
                      <path d="m3 7 9 6 9-6" />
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
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      aria-hidden="true"
                    >
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z" />
                    </svg>
                    {event.contactPhone}
                  </a>
                )}
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Телефон (<768): sticky-нижняя панель с safe-area — баллы +
          «Записаться», скроллит к карточке регистрации (§6 ТЗ). */}
      {mobileBarVisible && (
        <MobileCtaBar event={event} isAuthenticated={isAuthenticated} />
      )}

      <ToastContainer
        notifications={notifications}
        onClose={removeNotification}
      />
    </div>
  );
};

/* ── Sticky-CTA телефона ──────────────────────────────────────────── */

const MobileCtaBar = ({ event, isAuthenticated }) => {
  const navigate = useNavigate();
  const [cardVisible, setCardVisible] = useState(false);

  // Панель прячется, когда карточка регистрации уже на экране —
  // дублировать кнопку рядом с собой незачем.
  useEffect(() => {
    const target = document.getElementById("registration-card");
    if (!target || typeof IntersectionObserver === "undefined")
      return undefined;
    const io = new IntersectionObserver(
      ([entry]) =>
        setCardVisible(entry.isIntersecting && entry.intersectionRatio >= 0.35),
      { threshold: [0, 0.35, 1] },
    );
    io.observe(target);
    return () => io.disconnect();
  }, []);

  if (cardVisible) return null;

  const handleClick = () => {
    if (!isAuthenticated) {
      navigate("/dev-login");
      return;
    }
    document
      .getElementById("registration-card")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div className="mobile-cta">
      <span className="mobile-cta__points">
        +{event.participantPoints} баллов
      </span>
      <button type="button" className="mobile-cta__btn" onClick={handleClick}>
        Записаться
      </button>
    </div>
  );
};

export default EventDetail;
