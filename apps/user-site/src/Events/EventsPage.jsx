import React, { useState, useEffect, useRef, useMemo } from "react";
import EventCard from "./EventCard";
// Р3 (F-131, D1): новости в ленте мероприятий — секция НИЖЕ сетки событий.
import NewsFeed from "./NewsFeed";
import useEventStore, {
  useEvents,
  useEventLoading,
  useEventError,
} from "./eventStore";
import "./EventsPage.css";
import { EventsListSkeleton } from "../components/ui/Skeleton";
// Общий концепт заголовка страницы: H1 + краткое описание (PageHead).
import PageHead from "../components/layout/PageHead";
// Аудит A6: вместо сырого err.message — человекочитаемый словарь.
import { friendlyError } from "../lib/apiErrors";

const TABS = [
  { key: "upcoming", label: "Будущие", heading: "Будущие мероприятия" },
  { key: "past", label: "Прошедшие", heading: "Прошедшие мероприятия" },
];

const SORTS = [
  { key: "date-asc", label: "Сначала ближайшие", pastLabel: "Сначала ранние" },
  { key: "date-desc", label: "Сначала поздние", pastLabel: "Сначала недавние" },
  { key: "points", label: "Больше баллов", pastLabel: "Больше баллов" },
];

/* Режим отображения афиши: сетка 2×2 или список. Выбор живёт в
   localStorage — при возврате на страницу пользователь видит тот же
   режим (Baymard: сетка — визуальный выбор, список — сравнение). */
const readStoredView = () => {
  try {
    return localStorage.getItem("eventsView") === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
};
const storeView = (view) => {
  try {
    localStorage.setItem("eventsView", view);
  } catch {
    /* приватный режим — просто не сохраняем */
  }
};

const EventsPage = () => {
  const [activeTab, setActiveTab] = useState("upcoming");
  const [searchQuery, setSearchQuery] = useState("");
  const [deferredQuery, setDeferredQuery] = useState("");
  const [sort, setSort] = useState("date-asc");
  const [view, setView] = useState(readStoredView);
  const segRef = useRef(null);

  const events = useEvents();
  const isLoading = useEventLoading();
  const error = useEventError();
  const fetchEvents = useEventStore((state) => state.fetchEvents);
  const clearError = useEventStore((state) => state.clearError);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  useEffect(() => {
    document.title = "Мероприятия · Спортклуб ТПУ";
  }, []);

  /* Поиск с паузой 200 мс: live-счётчик не тараторит на каждый keystroke. */
  useEffect(() => {
    const t = setTimeout(() => setDeferredQuery(searchQuery.trim()), 200);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const handleSearchKeyDown = (e) => {
    if (e.key === "Escape") setSearchQuery("");
  };

  /* Аудит A5: стрелки ←/→ + Home/End, roving tabindex, фокус следует
     за активным сегментом. */
  const handleSegKeyDown = (e) => {
    const keys = ["ArrowRight", "ArrowLeft", "Home", "End"];
    if (!keys.includes(e.key)) return;
    e.preventDefault();
    let nextKey;
    if (e.key === "Home") nextKey = TABS[0].key;
    else if (e.key === "End") nextKey = TABS[TABS.length - 1].key;
    else nextKey = activeTab === "upcoming" ? "past" : "upcoming";
    setActiveTab(nextKey);
    const idx = TABS.findIndex((t) => t.key === nextKey);
    const btn = segRef.current?.querySelectorAll("[role='tab']")[idx];
    btn?.focus();
  };

  const splitByTab = (list) => {
    const now = new Date();
    const upcoming = [];
    const past = [];
    list.forEach((event) => {
      const eventDate = new Date(event.startDate);
      if (eventDate >= now) upcoming.push(event);
      else past.push(event);
    });
    return { upcoming, past };
  };

  // Живые счётчики сегментов из того же запроса, что и список.
  const { upcoming, past } = splitByTab(events);
  const counts = { upcoming: upcoming.length, past: past.length };

  const displayedEvents = useMemo(() => {
    const base = activeTab === "upcoming" ? upcoming : past;
    const q = deferredQuery.toLowerCase();
    const filtered = q
      ? base.filter((event) =>
          [event.title, event.location, event.sport?.name]
            .filter(Boolean)
            .some((field) => field.toLowerCase().includes(q)),
        )
      : [...base];
    const byDate = (a, b) => new Date(a.startDate) - new Date(b.startDate);
    if (sort === "date-asc") filtered.sort(byDate);
    else if (sort === "date-desc") filtered.sort((a, b) => byDate(b, a));
    else
      filtered.sort(
        (a, b) => (b.participantPoints || 0) - (a.participantPoints || 0),
      );
    return filtered;
  }, [upcoming, past, activeTab, deferredQuery, sort]);

  const handleRetry = () => {
    clearError();
    fetchEvents();
  };

  const handleViewChange = (next) => {
    setView(next);
    storeView(next);
  };

  const handleResetFilters = () => {
    setSearchQuery("");
    setDeferredQuery("");
    setSort("date-asc");
  };

  const filtersActive = Boolean(deferredQuery) || sort !== "date-asc";
  const activeTabMeta = TABS.find((t) => t.key === activeTab);

  /* Полный контекстный текст для live-региона (§7): что считаем и
     по какому запросу, без перемещения фокуса. */
  const liveText = isLoading
    ? "Загружаем афишу"
    : error
      ? ""
      : deferredQuery
        ? `${activeTabMeta.heading}: найдено ${displayedEvents.length} по запросу «${deferredQuery}»`
        : `${activeTabMeta.heading}: ${displayedEvents.length}`;

  const renderPanelContent = () => {
    if (isLoading) {
      return <EventsListSkeleton count={view === "list" ? 4 : 6} />;
    }
    if (error) {
      /* Аудит A6: честная ошибка — причина по-человечески, одна
         secondary-кнопка повторной попытки (§6 empty/failed). */
      return (
        <div className="state-msg" role="alert">
          <span className="state-msg__icon state-msg__icon--red">
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="8.5" />
              <path d="M12 7.5v5.5M12 16.5h.01" />
            </svg>
          </span>
          <h3>Не удалось загрузить афишу</h3>
          <p>{friendlyError(error)}</p>
          <button type="button" className="state-btn" onClick={handleRetry}>
            Повторить
          </button>
        </div>
      );
    }
    if (displayedEvents.length > 0) {
      return (
        <div
          role="list"
          aria-label={activeTabMeta.heading}
          className={
            view === "list" ? "events-grid events-grid--list" : "events-grid"
          }
        >
          {displayedEvents.map((event) => (
            <div role="listitem" className="events-grid__item" key={event.id}>
              <EventCard
                event={event}
                isPast={activeTab === "past"}
                layout={view}
                headingLevel={3}
              />
            </div>
          ))}
        </div>
      );
    }
    /* Пустой результат: одна панель, две строки, одна secondary. */
    return (
      <div className="state-msg">
        <span className="state-msg__icon state-msg__icon--gray">
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
        </span>
        <h3>Ничего не найдено</h3>
        <p>
          {deferredQuery
            ? `По запросу «${deferredQuery}» мероприятий нет. Попробуйте другое слово или сбросьте фильтры.`
            : activeTab === "upcoming"
              ? "Новые мероприятия появятся здесь скоро."
              : "Здесь будут отображаться прошедшие мероприятия."}
        </p>
        {filtersActive && (
          <button
            type="button"
            className="state-btn"
            onClick={handleResetFilters}
          >
            Сбросить фильтры
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="events-page">
      {/* Заголовок страницы — общий концепт PageHead: «Мероприятия» +
          краткое описание; краткий ответ на «что здесь можно сделать». */}
      <PageHead
        title="Мероприятия"
        lead="Афиша клуба: турниры, кроссы и заплывы. Регистрируйтесь, выходите на старт и получайте баллы за участие и поддержку."
      />

      {/* Тулбар: сегмент-контроль с живыми счётчиками, поиск, сортировка
          и переключатель «Сетка / Список». */}
      <div className="events-toolbar">
        <div
          className="events-seg"
          role="tablist"
          aria-label="Фильтр мероприятий по времени"
          ref={segRef}
          onKeyDown={handleSegKeyDown}
        >
          {TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.key}
              tabIndex={activeTab === tab.key ? 0 : -1}
              className="seg-btn"
              id={`tab-${tab.key}`}
              aria-controls={`events-panel-${tab.key}`}
              onClick={() => setActiveTab(tab.key)}
            >
              {tab.label}
              <span className="seg-count">{counts[tab.key]}</span>
            </button>
          ))}
        </div>

        <div className="events-tools">
          <div className="events-search">
            <label
              className="events-search-label"
              htmlFor="events-search-input"
            >
              Поиск
            </label>
            <div className="events-search-box">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="6.5" />
                <path d="m16 16 4.5 4.5" />
              </svg>
              <input
                id="events-search-input"
                type="search"
                inputMode="search"
                placeholder="Например: кубок ректора"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                className="events-search-input"
              />
              {searchQuery && (
                <button
                  type="button"
                  className="events-search-clear"
                  onClick={() => setSearchQuery("")}
                  aria-label="Очистить поиск"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    aria-hidden="true"
                  >
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              )}
            </div>
          </div>

          <div className="events-sort">
            <label className="events-search-label" htmlFor="events-sort-select">
              Сортировка
            </label>
            <div className="events-sort-box">
              <select
                id="events-sort-select"
                className="events-sort-select"
                value={sort}
                onChange={(e) => setSort(e.target.value)}
              >
                {SORTS.map((option) => (
                  <option key={option.key} value={option.key}>
                    {activeTab === "past" ? option.pastLabel : option.label}
                  </option>
                ))}
              </select>
              <svg
                className="events-sort-chevron"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9.5 6 6 6-6" />
              </svg>
            </div>
          </div>

          {/* Сетка — крупные плакатные карточки 2 в ряд; список —
              плотные горизонтальные строки для сравнения деталей. */}
          <div
            className="view-toggle"
            role="group"
            aria-label="Режим отображения"
          >
            <button
              type="button"
              className="vt-btn"
              aria-pressed={view === "grid"}
              title="Сетка: 2 в ряд"
              aria-label="Сетка"
              onClick={() => handleViewChange("grid")}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="4" y="4" width="7" height="7" rx="1.5" />
                <rect x="13" y="4" width="7" height="7" rx="1.5" />
                <rect x="4" y="13" width="7" height="7" rx="1.5" />
                <rect x="13" y="13" width="7" height="7" rx="1.5" />
              </svg>
            </button>
            <button
              type="button"
              className="vt-btn"
              aria-pressed={view === "list"}
              title="Список"
              aria-label="Список"
              onClick={() => handleViewChange("list")}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M9 6h11M9 12h11M9 18h11" />
                <path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Счётчик результатов: постоянный live-регион с полным контекстом. */}
      <p className="events-found" role="status" aria-live="polite">
        {liveText}
      </p>

      {/* Два tabpanel с собственными id: aria-controls каждого таба
          указывает на существующую панель (§7). Контент рендерится
          только в активной; заголовки секций — скрытые H2, карточки H3. */}
      {TABS.map((tab) => (
        <section
          key={tab.key}
          id={`events-panel-${tab.key}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab.key}`}
          hidden={activeTab !== tab.key}
          aria-busy={activeTab === tab.key && isLoading}
        >
          <h2 className="visually-hidden">{tab.heading}</h2>
          {activeTab === tab.key && renderPanelContent()}
        </section>
      ))}

      {/* Порядок страницы: афиша первая, новости секцией ниже. */}
      {activeTab === "upcoming" && !isLoading && !error && <NewsFeed />}
    </div>
  );
};

export default EventsPage;
