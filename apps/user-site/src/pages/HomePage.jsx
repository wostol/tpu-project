import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import "./tokens.css";
import "./base.css";
import styles from "./HomePage.module.css";
import heroImage from "../image/people.jpg";
// Задача 5: реальные мероприятия и уровни из БД
import { apiRequest } from "../auth/apiClient";
import { warn as logWarn } from "../lib/logger";
import { EventCardSkeleton } from "../components/ui/Skeleton";

/* GSAP + ScrollTrigger — скролл-анимации и parallax. */
gsap.registerPlugin(ScrollTrigger);

/* ---------- inline-SVG иконки (замена lucide-react) ---------- */
const PATHS = {
  usersRound: (
    <>
      <path d="M18 21a8 8 0 0 0-16 0" />
      <circle cx="10" cy="8" r="5" />
      <path d="M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3" />
    </>
  ),
  handHeart: (
    <>
      <path d="M11 14h2a2 2 0 0 0 2-2 2 2 0 0 0-2-2h-3c-.6 0-1.1.2-1.4.6L3 16" />
      <path d="m7 20 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9" />
      <path d="m2 15 6 6" />
      <path d="M19.5 8.5c.7-.7 1.5-1.6 1.5-2.5A2.73 2.73 0 0 0 16 4a2.78 2.78 0 0 0-5 2c0 1 .8 1.7 1.5 2.5L16 13Z" />
    </>
  ),
  waves: (
    <>
      <path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
      <path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
      <path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
    </>
  ),
};

const Icon = ({ name, size = 18, strokeWidth = 2, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    {PATHS[name]}
  </svg>
);

/* ---------- данные (статичные — фолбэк при ошибке API) ---------- */
// Фолбэк-мероприятия (если API недоступен). Иконка по категории.
const EVENT_ICON_BY_CATEGORY = {
  Футбол: "usersRound",
  Баскетбол: "usersRound",
  Волейбол: "usersRound",
  Плавание: "waves",
  Волонтёрство: "handHeart",
  Тренировка: "waves",
};
const fallbackEvents = [
  {
    type: "Командный спорт",
    title: "Турнир факультетов",
    icon: "usersRound",
    summary: "Командный формат: участие в турнире или поддержка игроков.",
  },
  {
    type: "Волонтёрство",
    title: "День спорта ТПУ",
    icon: "handHeart",
    summary: "Волонтёрская помощь при проведении мероприятия.",
  },
  {
    type: "Тренировка",
    title: "Открытая тренировка",
    icon: "waves",
    summary: "Спортивное занятие, открытое для участников программы.",
  },
];

// Фолбэк-уровни: имена — как в справочнике уровней (GET /levels).
const fallbackLevels = [
  { name: "Регистрация в клубе", threshold: "0", bonus: "2%" },
  { name: "Бронзовый лев", threshold: "500", bonus: "7%" },
  { name: "Серебряный лев", threshold: "1 200", bonus: "10%" },
  { name: "Золотой лев", threshold: "2 500", bonus: "15%" },
  { name: "Платиновый лев", threshold: "3 500", bonus: "17%" },
  { name: "Сибирский лев", threshold: "5 000", bonus: "20%" },
];

const steps = [
  {
    title: "Войдите через ТПУ",
    text: "Используйте аккаунт Томского политехнического университета.",
  },
  {
    title: "Выберите событие и роль",
    text: "Запишитесь как участник, болельщик, волонтёр или капитан.",
  },
  {
    title: "Участвуйте и получайте баллы",
    text: "Баллы начисляются за участие и копятся до следующего уровня.",
  },
];

// ─── Задача 5: форматирование даты мероприятия ─────────────────────────────
const formatEventDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const date = d.toLocaleString("ru-RU", { day: "numeric", month: "long" });
  const time = d.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const year = d.getFullYear();
  const nowYear = new Date().getFullYear();
  return year !== nowYear ? `${date} ${year}, ${time}` : `${date}, ${time}`;
};

/* ---------- компонент ---------- */
export default function HomePage() {
  const rootRef = useRef(null);

  // Задача 5: реальные мероприятия и уровни из БД.
  const [events, setEvents] = useState(fallbackEvents);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [levels, setLevels] = useState(fallbackLevels);

  // Задача 5: тянем мероприятия (ближайшие 3) и уровни.
  useEffect(() => {
    let alive = true;

    (async () => {
      try {
        const all = await apiRequest("/events");
        if (!alive) return;
        const now = Date.now();
        const upcoming = (Array.isArray(all) ? all : [])
          .filter((e) => new Date(e.startDate).getTime() >= now)
          .sort((a, b) => new Date(a.startDate) - new Date(b.startDate))
          .slice(0, 3)
          .map((e) => ({
            id: e.id,
            type: e.category || e.eventType || "Мероприятие",
            title: e.title,
            icon: EVENT_ICON_BY_CATEGORY[e.category] || "usersRound",
            summary: e.description,
            points: e.participantPoints,
            date: formatEventDate(e.startDate),
          }));
        if (upcoming.length) setEvents(upcoming);
      } catch (err) {
        logWarn(
          "[HomePage] events fetch failed, using fallback:",
          err?.message,
        );
      } finally {
        if (alive) setEventsLoading(false);
      }
    })();

    (async () => {
      try {
        const data = await apiRequest("/levels");
        if (!alive) return;
        const sorted = (Array.isArray(data) ? data : [])
          .slice()
          .sort((a, b) => a.minPoints - b.minPoints)
          .map((l, i) => ({
            name: l.name || `Уровень ${i + 1}`,
            threshold: l.minPoints.toLocaleString("ru-RU"),
            bonus: `${l.bonusPercent}%`,
          }));
        if (sorted.length) setLevels(sorted);
      } catch (err) {
        logWarn(
          "[HomePage] levels fetch failed, using fallback:",
          err?.message,
        );
      }
    })();

    return () => {
      alive = false;
    };
  }, []);

  /* ---------- GSAP ScrollTrigger: parallax hero + reveal секций ---------- */
  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reduced) return undefined;

    const ctx = gsap.context((self) => {
      const q = self.selector;
      gsap.to(q(`.${styles.heroBgImg}`), {
        yPercent: 16,
        ease: "none",
        scrollTrigger: {
          trigger: q(`.${styles.hero}`)[0],
          start: "top top",
          end: "bottom top",
          scrub: true,
        },
      });
      q("[data-reveal]").forEach((el) => {
        gsap.from(el, {
          y: 26,
          autoAlpha: 0,
          duration: 0.7,
          ease: "power3.out",
          scrollTrigger: { trigger: el, start: "top 88%", once: true },
        });
      });
    }, rootRef);

    return () => ctx.revert();
  }, []);

  return (
    <div className={`${styles.loyalty} page-home`} ref={rootRef}>
      <style>{`
        html { scroll-behavior: smooth; }
        @keyframes rise-in { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: translateY(0); } }
        .tpu-enter { animation: rise-in .7s cubic-bezier(.2,.75,.25,1) both; }
        .tpu-enter-delay { animation-delay: .12s; }
        .tpu-enter-delay-2 { animation-delay: .22s; }
        @media (prefers-reduced-motion: reduce) {
          html { scroll-behavior: auto; }
          .tpu-enter { animation: none; }
        }
      `}</style>

      <a href="#main-content" className={styles.skipLink}>
        К основному содержанию
      </a>

      <main id="main-content">
        {/* HERO · Stage: голова на пяти колоннах, фото клуба на семи.
            P1: надзаголовок называет программу, лид отвечает «что это ·
            для кого · что получу», действий — два, вход остался в шапке. */}
        <section id="top" className={styles.hero}>
          <div className={`container ${styles.heroInner}`}>
            <div className={styles.heroContent}>
              <p className={`${styles.heroEyebrow} tpu-enter tpu-enter-delay`}>
                Программа лояльности спортклуба ТПУ «Сибирские львы»
              </p>
              <h1 className={`${styles.heroTitle} tpu-enter tpu-enter-delay`}>
                Баллы за участие в спорте{" "}
                <span className={styles.accent}>ТПУ</span>
              </h1>
              <p className={`${styles.heroText} tpu-enter tpu-enter-delay-2`}>
                Записывайтесь на спортивные мероприятия университета, получайте
                баллы и обменивайте их на призы спортклуба — программа для
                студентов ТПУ.
              </p>
              <div className={styles.heroActions}>
                <Link to="/events" className={styles.btnPrimary}>
                  Выбрать мероприятие
                </Link>
                <a href="#how-it-works" className={styles.btnGhost}>
                  Как это работает
                </a>
              </div>
            </div>
            <div className={styles.heroVisual}>
              <figure
                className={`${styles.heroPhoto} tpu-enter tpu-enter-delay-2`}
              >
                <img
                  src={heroImage}
                  alt=""
                  className={styles.heroBgImg}
                  fetchPriority="high"
                />
              </figure>
              {/* Сигнатура на первом экране: концы лестницы уровней.
                  P1.4: нейтральная подпись без термина «Сибирский лев»,
                  ведёт в «Правила и уровни». */}
              <Link
                to="/levels"
                className={`${styles.heroScale} tpu-enter tpu-enter-delay-2`}
              >
                <span className={styles.heroScaleNums}>
                  <span className={styles.heroScaleNum}>0</span>
                  <span className={styles.heroScaleRule} aria-hidden="true" />
                  <span
                    className={`${styles.heroScaleNum} ${styles.heroScaleNumLast}`}
                  >
                    5 000
                  </span>
                </span>
                <span className={styles.heroScaleLabel}>
                  путь программы: от 0 до 5 000 баллов
                </span>
              </Link>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS · Steps: настоящий нумерованный список на мятной полосе.
            P2: блок поднят сразу за первым экраном, обмен баллов на призы
            обещан один раз — в лидe первого экрана. */}
        <section
          id="how-it-works"
          className={`${styles.band} ${styles.howSection}`}
        >
          <div className="container">
            <h2>Как это работает</h2>
            <ol className={styles.howList}>
              {steps.map(({ title, text }) => (
                <li key={title} className={styles.stepItem} data-reveal>
                  <h3 className={styles.stepTitle}>{title}</h3>
                  <p className={styles.stepCopy}>{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* EVENTS — задача 5: реальные мероприятия из БД.
            P3.4: служебная подпись заменена; ссылка ведёт в карточку события. */}
        <section id="events" className={styles.section}>
          <div className="container">
            <div className={styles.eventsHead}>
              <h2>Ближайшие мероприятия</h2>
            </div>
            <div className={styles.eventsGrid}>
              {eventsLoading ? (
                <>
                  {[...Array(3)].map((_, i) => (
                    <EventCardSkeleton key={i} />
                  ))}
                </>
              ) : (
                events.map((event) => (
                  <article
                    key={event.id || event.title}
                    className={styles.eventCard}
                    data-reveal
                  >
                    <h3 className={styles.eventTitle}>{event.title}</h3>
                    <div className={styles.eventMeta}>
                      <span className={styles.eventType}>
                        <Icon name={event.icon} size={16} /> {event.type}
                      </span>
                      {event.date && (
                        <span className={styles.eventDate}>{event.date}</span>
                      )}
                      {typeof event.points === "number" && (
                        <span className={styles.eventPoints}>
                          {event.points || 0} баллов
                        </span>
                      )}
                    </div>
                    <p className={styles.eventSummary}>{event.summary}</p>
                    <Link
                      to={event.id ? `/event/${event.id}` : "/events"}
                      className={styles.eventLink}
                    >
                      Как записаться
                    </Link>
                  </article>
                ))
              )}
            </div>
            <p className={styles.eventsNote}>
              {eventsLoading
                ? "Загрузка мероприятий из расписания…"
                : "Полные условия — в карточке события."}
            </p>
          </div>
        </section>

        {/* LEVELS · сигнатура: лестница от 0 до 5000 на синем поле.
            P3.1: каждая строка подписана именем уровня из GET /levels;
            P3.2: бонус расшифрован при первом упоминании;
            P2: семипредметный подвал свёрнут в ссылку на правила. */}
        <section id="levels" className={styles.levelsSection}>
          <div className="container">
            <div className={styles.levelsGrid}>
              <div className={styles.levelsLeft}>
                <h2>Уровни и призы</h2>
                <p className={styles.levelsIntro}>
                  Баллы копятся от мероприятия к мероприятию и открывают уровни
                  — от регистрации в клубе до «Сибирского льва».
                </p>
                <p className={styles.levelsNote}>
                  Бонус уровня — процент от баллов за мероприятия, который
                  дублируется в зачёт по физическому воспитанию.
                </p>
                <Link to="/levels" className={styles.levelsLink}>
                  Полные правила программы
                </Link>
              </div>
              <div className={styles.levelsRight}>
                <ol className={styles.levelsList}>
                  {levels.map(({ name, threshold, bonus }) => (
                    <li
                      key={threshold}
                      className={styles.levelItem}
                      data-reveal
                    >
                      <h3 className={styles.levelThreshold}>
                        <span className={styles.levelNum}>{threshold}</span>{" "}
                        <span className={styles.levelUnit}>баллов</span>
                        <span className={styles.levelName}>{name}</span>
                      </h3>
                      <span className={styles.levelBonus}>{bonus}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
            <div className={styles.levelsFoot}>
              <p>Призы каждого уровня — в правилах программы.</p>
            </div>
          </div>
        </section>

        {/* CTA · закрытие: действие страницы на глубоком синем.
            P2: формулировка разошлась с первым экраном; рядом — строка
            «Призы за баллы» с путём в магазин (мерч-сетка ушла в магазин). */}
        <section id="sign-in" className={`${styles.band} ${styles.ctaSection}`}>
          <div className={`container ${styles.ctaInner}`}>
            <div>
              <h2 className={styles.ctaTitle}>Начните с ближайшего события</h2>
              <p className={styles.ctaText}>
                Выберите событие этой недели и проверьте условия участия в его
                карточке.
              </p>
            </div>
            <Link
              to="/events"
              className={`${styles.btnPrimary} ${styles.ctaBtn}`}
            >
              Смотреть мероприятия
            </Link>
          </div>
          <div className={`container ${styles.ctaShop}`}>
            <p className={styles.ctaShopText}>
              Призы за баллы — в магазине спортклуба.
            </p>
            <Link to="/shop" className={styles.btnGhost}>
              Перейти в магазин
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
