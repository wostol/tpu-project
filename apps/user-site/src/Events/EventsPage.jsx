import React, { useEffect, useState } from "react";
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
import { useTabList } from "../lib/useTabList";

/*
 * Афиша мероприятий.
 *
 * F31 (P1): табы «Будущие/Прошедшие» — полный паттерн WAI-ARIA Tabs:
 * role=tablist/tab, aria-selected, roving tabindex, ←/→/Home/End,
 * aria-controls ↔ id панели (общий хук useTabList, тот же, что в
 * профиле). Поиск имеет aria-label (был и раньше), Esc очищает.
 */

const TAB_KEYS = ["upcoming", "past"];
const TAB_LABELS = { upcoming: "Будущие", past: "Прошедшие" };

const EventsPage = () => {
  const [activeTab, setActiveTab] = useState("upcoming");
  const [searchQuery, setSearchQuery] = useState("");

  const events = useEvents();
  const isLoading = useEventLoading();
  const error = useEventError();
  const fetchEvents = useEventStore((state) => state.fetchEvents);

  const tabs = useTabList({
    keys: TAB_KEYS,
    activeKey: activeTab,
    onActivate: setActiveTab,
    label: "Фильтр мероприятий",
  });

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      setSearchQuery("");
    }
  };

  const filterEvents = (list, tab) => {
    const now = new Date();
    return list.filter((event) => {
      const eventDate = new Date(event.startDate);
      return tab === "upcoming" ? eventDate >= now : eventDate < now;
    });
  };

  const displayedEvents = filterEvents(events, activeTab).filter((event) =>
    event.title.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  const hasFilters = searchQuery.trim() !== "";

  const resetFilters = () => {
    setSearchQuery("");
    setActiveTab("upcoming");
  };

  return (
    <div className="events-page">
      <div className="events-header">
        <h1 className="events-title">Мероприятия</h1>
      </div>

      {/* Табы и поиск в одном ряду: поле всегда видимо на десктопе,
          на мобильном переносится под табы. */}
      <div className="events-toolbar">
        <div {...tabs.tablistProps} className="events-tabs">
          {TAB_KEYS.map((key) => (
            <button
              key={key}
              {...tabs.tabProps(key)}
              className={`tab-btn ${activeTab === key ? "active" : ""}`}
              onClick={() => setActiveTab(key)}
            >
              {TAB_LABELS[key]}
            </button>
          ))}
        </div>

        <div className="events-search">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
          <input
            type="text"
            placeholder="Поиск по названию"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            className="events-search-input"
            aria-label="Поиск мероприятий"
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
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Счётчик результатов живого поиска. */}
      {searchQuery.trim() && !isLoading && !error && (
        <p className="events-found" aria-live="polite">
          {displayedEvents.length > 0
            ? `Найдено: ${displayedEvents.length}`
            : "Ничего не найдено"}
        </p>
      )}

      {/* F33: пустое состояние с кнопкой сброса — не тупик. */}
      <div {...tabs.tabpanelProps(activeTab)}>
        {isLoading ? (
          <EventsListSkeleton count={6} />
        ) : error ? (
          <div className="error-container">
            <svg width="64" height="64" viewBox="0 0 24 24" fill="#dc3545">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
            </svg>
            <h3>Ошибка загрузки</h3>
            <p>{error}</p>
            <button onClick={fetchEvents} className="retry-btn">
              Попробовать снова
            </button>
          </div>
        ) : (
          <div className="events-grid">
            {displayedEvents.length > 0 ? (
              displayedEvents.map((event) => (
                <EventCard
                  key={event.id}
                  event={event}
                  isPast={activeTab === "past"}
                />
              ))
            ) : (
              <div className="no-events">
                <svg width="64" height="64" viewBox="0 0 24 24" fill="#6c757d">
                  <path d="M9 11H7v2h2v-2zm4 0h-2v2h2v-2zm4 0h-2v2h2v-2zm2-7h-1V2h-2v2H8V2H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V9h14v11z" />
                </svg>
                <h3>Мероприятий не найдено</h3>
                <p>
                  {searchQuery
                    ? "Попробуйте изменить поисковый запрос"
                    : activeTab === "upcoming"
                      ? "Новые мероприятия появятся здесь скоро"
                      : "Здесь будут отображаться прошедшие мероприятия"}
                </p>
                {hasFilters && (
                  <button
                    type="button"
                    className="events-reset-btn"
                    onClick={resetFilters}
                  >
                    Сбросить фильтр
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Порядок страницы — афиша первая, новости секцией ниже. */}
      {activeTab === "upcoming" && !isLoading && !error && <NewsFeed />}
    </div>
  );
};

export default EventsPage;
