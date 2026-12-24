import { useState, useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import "./tokens.css";
import "./base.css";
import styles from "./HomePage.module.css";
import heroImage from "../image/rules/team-cheer.png";
// Аудит v4 · F5: события на главной рендерит карточка афиши — один
// визуальный язык с /events и «Мои мероприятия» (date-rail, статус
// набора, баллы), а не четвёртый формат карточки.
import EventCard from "../Events/EventCard";
import useEventStore, {
  useEvents,
  useEventLoading,
} from "../Events/eventStore";
// Уровни — из БД (GET /levels), фолбэк при ошибке API.
import { apiRequest } from "../auth/apiClient";
import { warn as logWarn } from "../lib/logger";

/* GSAP + ScrollTrigger — скролл-анимации и parallax. */
gsap.registerPlugin(ScrollTrigger);

/* ---------- данные (статичные — фолбэк при ошибке API) ---------- */
// Дата фолбэка — относительно сегодняшнего дня: карточки всегда
// выглядят предстоящими, сколько бы ни прошло с последнего релиза.
const dateFromNow = (days, hours) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hours, 0, 0, 0);
  return d.toISOString();
};

// Фолбэк-мероприятия: та же форма события, что приходит из БД (id,
// startDate, location, participantPoints, registrationDeadline) — их
// рендерит обычная карточка афиши.
const fallbackEvents = [
  {
    id: "fallback-tournament",
    title: "Турнир факультетов",
    sport: { name: "Командный спорт" },
    startDate: dateFromNow(10, 15),
    endDate: dateFromNow(10, 18),
    location: "Стадион «Политехник»",
    description: "Командный формат: участие в турнире или поддержка игроков.",
    participantPoints: 150,
    fanPoints: 30,
    registrationDeadline: dateFromNow(7, 21),
    status: "active",
  },
  {
    id: "fallback-sport-day",
    title: "День спорта ТПУ",
    sport: { name: "Волонтёрство" },
    startDate: dateFromNow(17, 9),
    endDate: dateFromNow(17, 14),
    location: "Спорткомплекс «Политехник»",
    description: "Волонтёрская помощь при проведении мероприятия.",
    participantPoints: 80,
    fanPoints: 0,
    registrationDeadline: dateFromNow(14, 21),
    status: "active",
  },
  {
    id: "fallback-training",
    title: "Открытая тренировка",
    sport: { name: "Тренировка" },
    startDate: dateFromNow(21, 18),
    endDate: dateFromNow(21, 19),
    location: "Спортзал № 3, корпус 8",
    description: "Спортивное занятие, открытое для участников программы.",
    participantPoints: 60,
    fanPoints: 10,
    registrationDeadline: dateFromNow(20, 21),
    status: "active",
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
    title: "Выберите мероприятие и роль",
    text: "Запишитесь как участник, болельщик, волонтёр или капитан.",
  },
  {
    title: "Участвуйте и получайте баллы",
    text: "Баллы начисляются за участие и копятся до следующего уровня.",
  },
];

/* ---------- компонент ---------- */
export default function HomePage() {
  const rootRef = useRef(null);

  // Мероприятия — общий стор афиши: та же нормализация данных, что и на
  // /events (maxParticipants, registrationDeadline, sport) — карточка
  // главной не отличается от карточки афиши.
  const storeEvents = useEvents();
  const eventsLoading = useEventLoading();
  const fetchEvents = useEventStore((state) => state.fetchEvents);

  // Уровни: тянем из БД, фолбэк — статичный справочник.
  const [levels, setLevels] = useState(fallbackLevels);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  // Ближайшие три предстоящих; при пустом ответе — фолблок-набор.
  const events = useMemo(() => {
    const now = Date.now();
    const upcoming = storeEvents
      .filter((e) => new Date(e.startDate).getTime() >= now)
      .sort((a, b) => new Date(a.startDate) - new Date(b.startDate))
      .slice(0, 3);
    return upcoming.length ? upcoming : fallbackEvents;
  }, [storeEvents]);

  useEffect(() => {
    let alive = true;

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
            Аудит v4: eyebrow сокращён — хедер уже назвал клуб; H1 одним
            цветом; шкала 0…5 000 переехала в «Уровни и бонусы»; действие
            одно залитое — navy primary (§6.3), «Как это работает» — ghost. */}
        <section id="top" className={styles.hero}>
          <div className={`container ${styles.heroInner}`}>
            <div className={styles.heroContent}>
              <p className={`${styles.heroEyebrow} tpu-enter tpu-enter-delay`}>
                Программа лояльности
              </p>
              <h1 className={`${styles.heroTitle} tpu-enter tpu-enter-delay`}>
                Баллы за участие в спорте ТПУ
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
                <a href="#how-it-works" className={styles.ghostLink}>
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
                  alt="Студенты клуба в форме «Сибирских львов» поддерживают команду на трибуне"
                  className={styles.heroBgImg}
                  fetchPriority="high"
                />
              </figure>
            </div>
          </div>
        </section>

        {/* HOW IT WORKS · Steps: процесс, а не таблица — panel-карточки
            шагов на ground-полосе (гейт «карточка vs фон ≥ 1.10», §2.1),
            номера navy 700 в brand-tint тайлах, коннекторы 1→2→3. */}
        <section
          id="how-it-works"
          className={`${styles.band} ${styles.howSection}`}
        >
          <div className="container">
            <h2>Как это работает</h2>
            <ol className={styles.howList}>
              {steps.map(({ title, text }, i) => (
                <li key={title} className={styles.stepItem} data-reveal>
                  <h3 className={styles.stepTitle}>{title}</h3>
                  <p className={styles.stepCopy}>{text}</p>
                  {i < steps.length - 1 && (
                    <span className={styles.stepArrow} aria-hidden="true">
                      <svg
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        focusable="false"
                      >
                        <path d="M4 12h15M13.5 6l6 6-6 6" />
                      </svg>
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* EVENTS — ближайшие три из общего стора афиши; карточка та же,
            что на /events (layout=list): date-rail, статус набора §2.6,
            баллы. «Как записаться» больше не дубль финального CTA — вся
            карточка ведёт в детали события. */}
        <section id="events" className={styles.section}>
          <div className="container">
            <div className={styles.eventsHead}>
              <h2>Ближайшие мероприятия</h2>
            </div>
            {eventsLoading && (
              <p className={styles.visuallyHidden} role="status">
                Загружаем расписание мероприятий
              </p>
            )}
            {eventsLoading ? (
              <div className={styles.eventsGrid} aria-hidden="true">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className={styles.eventSkeleton}>
                    <span className={styles.skeletonTile} />
                    <span className={styles.skeletonBody}>
                      <span
                        className={styles.skeletonLine}
                        style={{ width: "58%" }}
                      />
                      <span
                        className={styles.skeletonLine}
                        style={{ width: "38%" }}
                      />
                    </span>
                    <span className={styles.skeletonRail} />
                  </div>
                ))}
              </div>
            ) : (
              <div className={styles.eventsGrid}>
                {events.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    isPast={false}
                    layout="list"
                    headingLevel={3}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        {/* LEVELS · сигнатура: лестница от 0 до 5000 на синем поле.
            Аудит v4: секция честно названа «Уровни и бонусы» — призов на
            экране нет; зелёный в таблице несёт один смысл — процент-бонус;
            разделители строк — канонический --on-navy-hairline (§2.4). */}
        <section id="levels" className={styles.levelsSection}>
          <div className="container">
            <div className={styles.levelsGrid}>
              <div className={styles.levelsLeft}>
                <h2>Уровни и бонусы</h2>
                <p className={styles.levelsIntro}>
                  Баллы копятся от мероприятия к мероприятию и открывают уровни
                  — от регистрации в клубе до «Сибирского льва».
                </p>
                <p className={styles.levelsNote}>
                  Бонус уровня — процент от баллов за мероприятия, который
                  дублируется в зачёт по физическому воспитанию.
                </p>
                <Link to="/levels" className={styles.ghostLink}>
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
          </div>
        </section>

        {/* CTA · закрытие — светлый текстовый мост после navy-«Уровней»
            (§2.1 banding: полосы чередуются, перед navy-футером глаз
            отдыхает). Одна контурная secondary на всю секцию; путь в
            магазин — ghost-ссылка. */}
        <section id="sign-in" className={`${styles.band} ${styles.ctaSection}`}>
          <div className={`container ${styles.ctaInner}`}>
            <div>
              <h2 className={styles.ctaTitle}>
                Уровень растёт с каждым мероприятием
              </h2>
              <p className={styles.ctaText}>
                Начните с ближайшего мероприятия — запишитесь прямо в его
                карточке.
              </p>
            </div>
            <Link to="/events" className={styles.btnSecondary}>
              Смотреть все мероприятия
            </Link>
          </div>
          <div className={`container ${styles.ctaShop}`}>
            <p className={styles.ctaShopText}>
              Призы за баллы — в магазине спортклуба.
            </p>
            <Link to="/shop" className={styles.ghostLink}>
              Перейти в магазин
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
