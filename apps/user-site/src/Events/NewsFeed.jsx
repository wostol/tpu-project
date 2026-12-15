import { useState, useEffect } from "react";
import { apiRequest } from "../auth/apiClient";
import { imageUrl } from "../config";
import { error as logError } from "../lib/logger";

/**
 * NewsFeed — Р3 (F-131, D1): новости в ленте мероприятий.
 *
 * Аудит «Мероприятия» (P1): новости — секция ниже сетки событий
 * (порядок задаёт EventsPage), карточки компактные. Фолбэк-оформление
 * зависит от типа новости: «приём заявок» → флаг, «итоги/результаты» →
 * кубок, прочее → инфо; тон градиента — от той же категории. Одинаковой
 * заглушки «календарь на navy» для всех новостей больше нет.
 *
 * Источник данных: GET /api/news (B-202 — опубликованные посты,
 * закреплённые сверху). До подключения обновлённого бэкенда вёрстка
 * отрабатывает на ЛОКАЛЬНЫХ данных сида (те же посты, что сеет
 * prisma/seed.ts) — при ошибке запроса подставляются они.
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

// Глифы тем (Material Icons, 24×24).
const ICON_FLAG = "M14.4 6L14 4H5v17h2v-7h5.6l.4 2h7V6z";
const ICON_TROPHY =
  "M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94.63 1.5 1.98 2.63 3.61 2.96V17H7v2h10v-2h-4v-1.1c1.63-.33 2.98-1.46 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z";
const ICON_INFO =
  "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z";

/** Тип новости по ключевым словам → { глиф, тон градиента }. */
const classifyNews = (item) => {
  const text = `${item.title ?? ""} ${item.excerpt ?? ""}`;
  if (/(при[её]м|заявк|регистрац|кубок|турнир|спартакиад)/i.test(text)) {
    return { path: ICON_FLAG, tone: "#0b5cad" };
  }
  if (
    /(итог|результат|подводим|чемпион|победит|рекорд|фини|кросс|медал)/i.test(
      text,
    )
  ) {
    return { path: ICON_TROPHY, tone: "#2e7d32" };
  }
  return { path: ICON_INFO, tone: "#06315e" };
};

const formatDate = (iso) => {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
  });
};

const NewsCard = ({ item }) => {
  const theme = classifyNews(item);
  return (
    <article className="news-card" aria-label="Новость клуба">
      {item.coverUrl ? (
        <img
          src={imageUrl(item.coverUrl)}
          alt=""
          className="news-card__cover"
          loading="lazy"
        />
      ) : (
        <div
          className="news-card__cover news-card__cover--fallback"
          style={{
            background: `linear-gradient(135deg, ${theme.tone} 0%, #04213f 100%)`,
          }}
          aria-hidden="true"
        >
          <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor">
            <path d={theme.path} />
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
              Закреплено
            </span>
          )}
        </div>
        <h3 className="news-card__title">{item.title}</h3>
        <p className="news-card__excerpt">{item.excerpt}</p>
      </div>
    </article>
  );
};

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
