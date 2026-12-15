import { useState, useEffect } from "react";
import { apiRequest } from "../auth/apiClient";
import { imageUrl } from "../config";
import { error as logError } from "../lib/logger";

/**
 * NewsFeed — Р3 (F-131, D1): карточки новостей в ленте мероприятий.
 *
 * Источник данных: GET /api/news (B-202 — опубликованные посты,
 * закреплённые сверху). До подключения обновлённого бэкенда вёрстка
 * отрабатывает на ЛОКАЛЬНЫХ данных сида (те же посты, что сеет
 * prisma/seed.ts) — при ошибке запроса подставляются они, затем
 * переключение на живой ответ происходит само (пересборка).
 */

// Сид-фолбэк — зеркалит prisma/seed.ts (раздел «Этап 7: новости»).
const SEED_NEWS = [
  {
    id: 1,
    title: "Открыт приём заявок на Межфакультетский кубок по футболу",
    excerpt:
      "Сборные факультетов собираются на традиционный турнир 11×11 — регистрация команд до конца недели.",
    coverUrl: null,
    pinned: true,
    publishedAt: new Date(Date.now() - 6 * 86400000).toISOString(),
  },
  {
    id: 2,
    title: "Итоги лыжного кросса «Политехник»",
    excerpt:
      "Три сотни участников, две дистанции и общий финиш в лесопарке — подводим результаты кросса.",
    coverUrl: null,
    pinned: false,
    publishedAt: new Date(Date.now() - 23 * 86400000).toISOString(),
  },
];

const formatDate = (iso) => {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
  });
};

const NewsCard = ({ item }) => (
  <article className="news-card" aria-label="Новость клуба">
    {item.coverUrl ? (
      <img
        src={imageUrl(item.coverUrl)}
        alt=""
        className="news-card__cover"
        loading="lazy"
      />
    ) : (
      <div className="news-card__cover news-card__cover--fallback">
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M19 3h-1V1h-2v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H5V9h14v10zM7 11h5v5H7v-5zm7 0h3v2h-3v-2zm0 3h3v2h-3v-2z" />
        </svg>
      </div>
    )}
    <div className="news-card__body">
      <div className="news-card__meta">
        <span className="news-card__tag">Новость</span>
        <time className="news-card__date" dateTime={item.publishedAt ?? ""}>
          {formatDate(item.publishedAt)}
        </time>
        {item.pinned && (
          <span className="news-card__pinned" title="Закреплено">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M14 4v5c0 1.12.37 2.16 1 3h-6c.63-.84 1-1.88 1-3V4h4m3-2H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c0 0 0 0 0 0-1.66 0-3-1.34-3-3V4h1c.55 0 1-.45 1-1s-.45-1-1-1z" />
            </svg>
          </span>
        )}
      </div>
      <h3 className="news-card__title">{item.title}</h3>
      <p className="news-card__excerpt">{item.excerpt}</p>
    </div>
  </article>
);

const NewsFeed = () => {
  const [news, setNews] = useState([]);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // B-202: живой ответ; пустой массив = новостей просто нет.
        const data = await apiRequest("/news?limit=6", { method: "GET" });
        if (!cancelled) {
          const list = Array.isArray(data) ? data : [];
          setNews(list);
          setVisible(list.length > 0);
        }
      } catch (e) {
        // Бэкенд ещё не обновлён (нет /news) — вёрстка на данных сида.
        logError("News API недоступен, показаны сид-новости:", e?.message);
        if (!cancelled) {
          setNews(SEED_NEWS);
          setVisible(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!visible) return null;

  return (
    <section className="news-feed" aria-label="Новости клуба">
      <h2 className="news-feed__title">Новости клуба</h2>
      <div className="news-feed__list">
        {news.map((item) => (
          <NewsCard key={item.id} item={item} />
        ))}
      </div>
    </section>
  );
};

export default NewsFeed;
