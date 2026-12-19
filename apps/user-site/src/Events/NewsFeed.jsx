import { useState, useEffect, useCallback } from "react";
import { apiRequest } from "../auth/apiClient";
import { imageUrl } from "../config";
import { error as logError, warn as logWarn } from "../lib/logger";

/**
 * NewsFeed — Р3 (F-131, D1): новости в ленте мероприятий.
 *
 * Редизайн v2 (аудит A4, A13):
 *  • фолбэк-обложка новости — единый navy-плакат с глифом темы
 *    (флаг / кубок / инфо); цветовых тонов по типу новости больше нет;
 *  • сид-подстановка при ошибке API работает ТОЛЬКО в dev-режиме и
 *    помечена тегом «Демо» — в проде никаких выдуманных «новостей»,
 *    честный блок ошибки с кнопкой повторной попытки;
 *  • даты демо-новостей фиксированы, а не «всегда свежие» от Date.now().
 *
 * Источник данных: GET /api/news (B-202 — опубликованные посты,
 * закреплённые сверху).
 */

// Сид-фолбэк — зеркалит prisma/seed.ts (раздел «Этап 7: новости»).
// Только dev: фиксированные даты, явная пометка «Демо» в интерфейсе.
const SEED_NEWS = [
  {
    id: 1,
    title: "Открыт приём заявок на Межфакультетский кубок по футболу",
    excerpt:
      "Сборные факультетов собираются на традиционный турнир 11×11 — регистрация команд до конца недели.",
    coverUrl: null,
    pinned: true,
    publishedAt: "2026-12-12T09:00:00.000Z",
  },
  {
    id: 2,
    title: "Итоги лыжного кросса «Политехник»",
    excerpt:
      "Три сотни участников, две дистанции и общий финиш в лесопарке — подводим результаты кросса.",
    coverUrl: null,
    pinned: false,
    publishedAt: "2026-11-25T09:00:00.000Z",
  },
];

// Глифы тем (Material Icons, 24×24). Тон фолбэка единый — navy.
const ICON_FLAG = "M14.4 6L14 4H5v17h2v-7h5.6l.4 2h7V6z";
const ICON_TROPHY =
  "M19 5h-2V3H7v2H5c-1.1 0-2 .9-2 2v1c0 2.55 1.92 4.63 4.39 4.94.63 1.5 1.98 2.63 3.61 2.96V17H7v2h10v-2h-4v-1.1c1.63-.33 2.98-1.46 3.61-2.96C19.08 12.63 21 10.55 21 8V7c0-1.1-.9-2-2-2zM5 8V7h2v3.82C5.84 10.4 5 9.3 5 8zm14 0c0 1.3-.84 2.4-2 2.82V7h2v1z";
const ICON_INFO =
  "M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z";

/** Тип новости по ключевым словам → глиф (тон единый, navy). */
const classifyNews = (item) => {
  const text = `${item.title ?? ""} ${item.excerpt ?? ""}`;
  if (/(при[её]м|заявк|регистрац|кубок|турнир|спартакиад)/i.test(text)) {
    return ICON_FLAG;
  }
  if (
    /(итог|результат|подводим|чемпион|победит|рекорд|фини|кросс|медал)/i.test(
      text,
    )
  ) {
    return ICON_TROPHY;
  }
  return ICON_INFO;
};

const formatDate = (iso) => {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
  });
};

const NewsCard = ({ item, demo = false }) => {
  const iconPath = classifyNews(item);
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
        // Единый navy-плакат с глифом темы — градиент задан в CSS
        // (news-card__cover--fallback), инлайн-тонов больше нет.
        <div
          className="news-card__cover news-card__cover--fallback"
          aria-hidden="true"
        >
          <svg width="30" height="30" viewBox="0 0 24 24" fill="currentColor">
            <path d={iconPath} />
          </svg>
        </div>
      )}
      <div className="news-card__body">
        <div className="news-card__meta">
          <span
            className={`news-card__tag ${demo ? "news-card__tag--demo" : ""}`}
          >
            {demo ? "Демо" : "Новость"}
          </span>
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
  const [demo, setDemo] = useState(false);
  const [failed, setFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);
  const [reloading, setReloading] = useState(false);

  const loadNews = useCallback(async () => {
    let cancelled = false;
    setReloading(true);
    try {
      // B-202: живой ответ; пустой массив = новостей просто нет.
      const data = await apiRequest("/news?limit=6", { method: "GET" });
      if (!cancelled) {
        const list = Array.isArray(data) ? data : [];
        setNews(list);
        setVisible(list.length > 0);
        setDemo(false);
        setFailed(false);
      }
    } catch (e) {
      if (!cancelled) {
        logError("News API недоступен:", e?.message);
        if (import.meta.env.DEV) {
          // Dev-режим: показываем данные сида с явной пометкой «Демо».
          logWarn("NewsFeed: показаны демо-новости (dev-only)");
          setNews(SEED_NEWS);
          setVisible(true);
          setDemo(true);
          setFailed(false);
        } else {
          // Прод: честная ошибка, никаких выдуманных новостей (аудит A4).
          setNews([]);
          setVisible(false);
          setFailed(true);
        }
      }
    } finally {
      if (!cancelled) setReloading(false);
    }
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    loadNews();
  }, [loadNews, retryKey]);

  if (failed) {
    return (
      <section className="news-feed" aria-label="Новости клуба">
        <h2 className="news-feed__title">Новости клуба</h2>
        <div className="news-feed__error" role="alert">
          <span>
            Не удалось загрузить новости клуба. Проверьте подключение и
            попробуйте снова.
          </span>
          <button
            type="button"
            className="state-btn"
            onClick={() => setRetryKey((k) => k + 1)}
            disabled={reloading}
          >
            {reloading ? "Загружаем…" : "Попробовать снова"}
          </button>
        </div>
      </section>
    );
  }

  if (!visible) return null;

  return (
    <section className="news-feed" aria-label="Новости клуба">
      <h2 className="news-feed__title">Новости клуба</h2>
      <div className="news-feed__list">
        {news.map((item) => (
          <NewsCard key={item.id} item={item} demo={demo} />
        ))}
      </div>
    </section>
  );
};

export default NewsFeed;
