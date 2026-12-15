import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import styles from "./HomePage.module.css";
import useAuth from "../auth/useAuth";
import heroImage from "../image/people.jpg";
import { apiList } from "../auth/apiClient";
import { warn as logWarn } from "../lib/logger";
import { imageUrl } from "../config";
import { EventCardSkeleton } from "../components/ui/Skeleton";
import { formatEventDate } from "../lib/format";

/* GSAP + ScrollTrigger — скролл-анимации и parallax. */
gsap.registerPlugin(ScrollTrigger);

/*
 * Главная — по slop-аудиту (раздел 1) и F21–F28 дизайн-аудита:
 *
 *   - НЕТ декоративной нумерации (01…04) — иконка остаётся семантическим
 *     маркером типа (баллы/уровни/физ-ра/мерч), цифра лгала о порядке;
 *   - НЕТ seasonStats — секция никогда не заполнялась (мёртвый блок);
 *   - НЕТ фолбэк-каталогов (мерч/события/уровни) — при ошибке API
 *     честная заглушка без выдуманных данных;
 *   - герой говорит ОДНО утверждение (раньше одно и то же повторялось
 *     трижды: герой → benefits → FAQ);
 *   - «20–170 баллов» и «волонтёр» убраны (матрица начислений живёт в
 *     БД; роли записи — только участник и болельщик);
 *   - карточки событий ведут на /event/:id, а не на общий список (F23);
 *   - один <main> (F24), стили — в модуле, не inline (F25/F26);
 *   - id секций — по смыслу (F28).
 */

/* ---------- inline-SVG иконки (семантические маркеры типов) ---------- */
const PATHS = {
  arrowRight: <path d="M5 12h14M13 6l6 6-6 6" />,
  arrowUpRight: <path d="M7 17 17 7M8 7h9v9" />,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  award: (
    <>
      <circle cx="12" cy="8" r="6" />
      <path d="M15.48 12.89 17 22l-5-3-5 3 1.52-9.11" />
    </>
  ),
  medal: (
    <>
      <path d="M7.21 15 5 22l7-3 7 3-2.21-7" />
      <circle cx="12" cy="10" r="6" />
    </>
  ),
  footprints: (
    <>
      <path d="M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 0 1-2 2 2 2 0 0 1-2-2Z" />
      <path d="M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 0 0 2 2 2 2 0 0 0 2-2Z" />
    </>
  ),
  shoppingBag: (
    <>
      <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
      <path d="M3 6h18" />
      <path d="M16 10a4 4 0 0 1-8 0" />
    </>
  ),
  usersRound: (
    <>
      <path d="M18 21a8 8 0 0 0-16 0" />
      <circle cx="10" cy="8" r="5" />
      <path d="M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3" />
    </>
  ),
  waves: (
    <>
      <path d="M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
      <path d="M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
      <path d="M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
    </>
  ),
  bookOpen: (
    <>
      <path d="M12 7v14" />
      <path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z" />
    </>
  ),
  glassWater: (
    <>
      <path d="M5.3 4h13.4l-.9 14.5a2 2 0 0 1-2 1.5H8.2a2 2 0 0 1-2-1.5z" />
      <path d="M6 9h12" />
    </>
  ),
  shirt: (
    <path d="M20.42 11.42 16.96 7.96A2 2 0 0 0 15.55 7h-1.55V5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v2H7.45a2 2 0 0 0-1.41.54l-3.46 3.46a1 1 0 0 0 0 1.42l1.42 1.42a1 1 0 0 0 1.41 0L7 14v7a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-7l1.59 1.59a1 1 0 0 0 1.41 0l1.42-1.42a1 1 0 0 0 0-1.42z" />
  ),
  ticket: (
    <>
      <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
      <path d="M13 5v2" />
      <path d="M13 17v2" />
      <path d="M13 11v2" />
    </>
  ),
  userRound: (
    <>
      <path d="M20 21a8 8 0 0 0-16 0" />
      <circle cx="12" cy="8" r="5" />
    </>
  ),
  trophy: (
    <>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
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

/* ---------- данные секций ---------- */

/* Что даёт программа: четыре ПАРАЛЛЕЛЬНЫЕ сущности (не последовательность
 * и не нумерация) — иконка как семантический маркер типа. */
const benefits = [
  {
    icon: "award",
    title: "Баллы за участие",
    copy: "Баллы начисляются за участие и поддержку команды; сумма зависит от масштаба события и указана в его карточке.",
  },
  {
    icon: "medal",
    title: "Уровни и награды",
    copy: "Накопленные баллы открывают уровни программы, бонусы к физическому воспитанию и доступ к наградам.",
  },
  {
    icon: "footprints",
    title: "Зачёт по физ-ре",
    copy: "Баллы за отдельные типы мероприятий также засчитываются по физическому воспитанию. Условия указаны в карточке события.",
  },
  {
    icon: "shoppingBag",
    title: "Мерч за баллы",
    copy: "Обменивайте баллы на товары спортклуба. На уровне «Платиновый» действует скидка 10% в ФОЦ.",
  },
];

const steps = [
  {
    title: "Войдите через ТПУ",
    text: "Используйте аккаунт Томского политехнического университета.",
    icon: "userRound",
  },
  {
    title: "Выберите событие и роль",
    text: "Запишитесь как участник или болельщик; для командных событий соберите команду.",
    icon: "ticket",
  },
  {
    title: "Участвуйте и получайте баллы",
    text: "Организатор отмечает участие — баллы приходят в профиль, их можно обменять на мерч.",
    icon: "medal",
  },
];

/* FAQ — только вопросы, которые НЕ отвечены секциями выше
 * (slop:_hero → benefits → FAQ повторяли одно и то же трижды). */
const questions = [
  {
    q: "Как и когда можно отменить запись или заказ?",
    a: "Запись на мероприятие отменяется кнопкой «Отменить запись» в профиле или на странице события до его начала. Заказ — кнопкой «Отменить заказ», пока он в статусе «Оформлен»: баллы вернутся на баланс.",
  },
  {
    q: "Что будет, если не прийти на мероприятие?",
    a: "Посещение отмечает организатор после события. Без отметки участия баллы не начисляются — просто запишитесь на другое событие.",
  },
  {
    q: "Что делать, если баллы не пришли?",
    a: "Баллы начисляются после отметки посещения организатором. Если через два дня их нет — напишите в сообщество клуба: проверим протокол и доначислим.",
  },
];

const EVENT_ICON_BY_CATEGORY = {
  Плавание: "waves",
  Тренировка: "waves",
};

/* ---------- компонент ---------- */
export default function HomePage() {
  const { login } = useAuth();
  const [openFaq, setOpenFaq] = useState(null);
  const rootRef = useRef(null);

  /* Реальные данные: ближайшие события, товары, уровни. Фолбэков нет —
   * ошибка API = честная заглушка секции (slop-аудит, эвристика 5). */
  const [events, setEvents] = useState(null);
  const [eventsError, setEventsError] = useState(false);
  const [merch, setMerch] = useState(null);
  const [levels, setLevels] = useState(null);

  const handleLogin = () => {
    sessionStorage.setItem("returnUrl", "/events");
    login();
  };

  useEffect(() => {
    let alive = true;

    apiList("/events")
      .then(({ items }) => {
        if (!alive) return;
        const now = Date.now();
        const upcoming = items
          .filter((e) => new Date(e.startDate).getTime() >= now)
          .sort((a, b) => new Date(a.startDate) - new Date(b.startDate))
          .slice(0, 3);
        setEvents(upcoming);
      })
      .catch((err) => {
        logWarn("[HomePage] events fetch failed:", err?.message);
        if (alive) setEventsError(true);
      });

    apiList("/shop")
      .then(({ items }) => {
        if (!alive) return;
        setMerch(items.slice(0, 4));
      })
      .catch((err) => logWarn("[HomePage] shop fetch failed:", err?.message));

    apiList("/levels")
      .then(({ items }) => {
        if (!alive) return;
        setLevels(
          [...items].sort((a, b) => (a.minPoints ?? 0) - (b.minPoints ?? 0)),
        );
      })
      .catch((err) => logWarn("[HomePage] levels fetch failed:", err?.message));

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
      {/* HERO */}
      <section id="top" className={styles.hero}>
        <div className={styles.heroBg}>
          <img src={heroImage} alt="" className={styles.heroBgImg} />
          <div className={styles.heroOverlay} />
          <div className={styles.heroOverlayTop} />
        </div>
        <div className={styles.heroInner}>
          <div className={styles.heroContent}>
            <h1 className={`${styles.heroTitle} tpu-enter tpu-enter-delay`}>
              Баллы за участие
              <br />в спорте <span className={styles.accent}>ТПУ</span>
            </h1>
            <p className={`${styles.heroText} tpu-enter tpu-enter-delay-2`}>
              Участвуйте в мероприятиях спортклуба, зарабатывайте баллы,
              повышайте уровень и обменивайте баллы на мерч.
            </p>
            <div className={styles.heroActions}>
              <Link to="/events" className={styles.btnPrimary}>
                Выбрать мероприятие <Icon name="arrowRight" size={17} />
              </Link>
              <a href="#how-it-works" className={styles.btnGhost}>
                Как это работает <Icon name="arrowUpRight" size={16} />
              </a>
            </div>
            <button
              type="button"
              className={styles.heroLogin}
              onClick={handleLogin}
            >
              <Icon
                name="userRound"
                size={16}
                className={styles.heroLoginIcon}
              />
              Вход через аккаунт ТПУ
            </button>
          </div>
        </div>
      </section>

      {/* BENEFITS — что даёт программа (иконки, без номеров) */}
      <section id="benefits" className={styles.section}>
        <div className={styles.sectionInner}>
          <div className={styles.benefitsGrid}>
            <div className={styles.benefitsLeft}>
              <h2 className={styles.titleSerif}>Что даёт программа</h2>
              <a href="#levels" className={styles.eyebrowLink}>
                Пороги и бонусы <Icon name="arrowUpRight" size={15} />
              </a>
            </div>
            <div className={styles.benefitsRight}>
              {benefits.map(({ icon, title, copy }) => (
                <article key={title} className={styles.benefitCard} data-reveal>
                  <div className={styles.benefitHead}>
                    <span className={styles.benefitIconWrap}>
                      <Icon name={icon} size={18} />
                    </span>
                  </div>
                  <h3 className={styles.cardTitleSerif}>{title}</h3>
                  <p className={styles.benefitCopy}>{copy}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS — шаги без декоративных номеров */}
      <section id="how-it-works" className={styles.howSection}>
        <div className={styles.sectionInner}>
          <h2 className={styles.titleSerif}>Как это работает</h2>
          <ol className={styles.howList}>
            {steps.map(({ title, text, icon }) => (
              <li key={title} className={styles.stepItem} data-reveal>
                <div className={styles.stepHead}>
                  <Icon name={icon} size={19} className={styles.stepIcon} />
                </div>
                <h3 className={styles.stepTitle}>{title}</h3>
                <p className={styles.stepCopy}>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* EVENTS — ближайшие из расписания; карточка ведёт на событие (F23) */}
      <section id="events" className={styles.section}>
        <div className={styles.sectionInner}>
          <h2 className={styles.titleSerif}>Ближайшие мероприятия</h2>
          <div className={styles.eventsGrid}>
            {events === null && !eventsError ? (
              <>
                {[...Array(3)].map((_, i) => (
                  <EventCardSkeleton key={i} />
                ))}
              </>
            ) : eventsError ? (
              <div className={styles.eventsError}>
                Расписание не загрузилось — обновите страницу или откройте
                полную афишу.
              </div>
            ) : events.length === 0 ? (
              <div className={styles.eventsError}>
                Ближайших мероприятий нет — загляните в полную афишу.
              </div>
            ) : (
              events.map((event, index) => (
                <article
                  key={event.id}
                  className={styles.eventCard}
                  data-reveal
                >
                  <div
                    className={`${styles.eventBanner} ${index === 1 ? styles.eventBannerAlt : ""}`}
                  >
                    <span
                      className={`${styles.eventTag} ${index === 1 ? styles.eventTagAlt : ""}`}
                    >
                      <Icon
                        name={
                          EVENT_ICON_BY_CATEGORY[event.category] ?? "usersRound"
                        }
                        size={15}
                      />{" "}
                      {event.category || event.eventType || "Мероприятие"}
                    </span>
                  </div>
                  <div className={styles.eventBody}>
                    <h3 className={styles.eventTitle}>{event.title}</h3>
                    {event.startDate && (
                      <p className={styles.eventPointsLine}>
                        <Icon name="trophy" size={14} />{" "}
                        {event.participantPoints || 0} баллов ·{" "}
                        {formatEventDate(event.startDate)}
                      </p>
                    )}
                    <p className={styles.eventSummary}>{event.description}</p>
                    <Link to={`/event/${event.id}`} className={styles.eventBtn}>
                      Открыть событие <Icon name="arrowUpRight" size={14} />
                    </Link>
                  </div>
                </article>
              ))
            )}
          </div>
          <div className={styles.eventsNote}>
            <Link to="/events">Вся афиша →</Link>
          </div>
        </div>
      </section>

      {/* LEVELS — пороги и бонусы из справочника */}
      <section id="levels" className={styles.levelsSection}>
        <div id="rules" className={styles.sectionInner}>
          <div className={styles.levelsGrid}>
            <div className={styles.levelsLeft}>
              <h2 className={styles.titleWhite}>Уровни и бонусы</h2>
              <p className={styles.levelsIntro}>
                Уровни — от «Бронзового» до «Сибирского льва». Порог и бонус для
                каждого уровня указаны в списке.
              </p>
              <a href="#faq" className={styles.levelsCtaLink}>
                Вопросы об участии <Icon name="arrowUpRight" size={15} />
              </a>
            </div>
            <div className={styles.levelsRight}>
              <p className={styles.levelsHint}>
                Бонус к физическому воспитанию
              </p>
              {levels === null ? (
                <p className={styles.levelsHint}>Загружаем уровни…</p>
              ) : (
                <ol className={styles.levelsList}>
                  {levels.map((l, i) => (
                    <li
                      key={l.id ?? i}
                      className={styles.levelItem}
                      data-reveal
                    >
                      <h3 className={styles.levelThreshold}>
                        {(l.minPoints ?? 0).toLocaleString("ru-RU")} баллов
                      </h3>
                      <span className={styles.levelNameText}>{l.name}</span>
                      <span className={styles.levelBonus}>
                        +{l.bonusPercent ?? 0}%
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
          {levels !== null && levels.length > 0 && (
            <div className={styles.levelsFoot}>
              <p>
                <span className={styles.strong}>Награды за уровни:</span>{" "}
                {levels
                  .map((l) => l.prize)
                  .filter(Boolean)
                  .join(", ")}
                .
              </p>
            </div>
          )}
        </div>
      </section>

      {/* MERCH — товары из каталога; без каталога — без секции-выдумки */}
      {merch !== null && merch.length > 0 && (
        <section id="merch" className={styles.section}>
          <div className={styles.sectionInner}>
            <div className={styles.merchHeadRow}>
              <h2 className={styles.titleSerif}>Мерч за баллы</h2>
              <p className={styles.merchIntro}>
                Товары спортклуба можно получить в обмен на баллы.
              </p>
            </div>
            <div className={styles.merchGrid}>
              {merch.map((p, index) => (
                <article
                  key={p.id ?? p.name}
                  className={styles.merchCard}
                  data-reveal
                >
                  <div
                    className={`${styles.merchTile} ${index % 2 === 0 ? "" : styles.merchTileAlt}`}
                  >
                    <div className={styles.merchTileBar} />
                    {imageUrl(p.image) ? (
                      <img
                        src={imageUrl(p.image)}
                        alt={p.name}
                        className={styles.merchImg}
                      />
                    ) : (
                      <Icon
                        name="shoppingBag"
                        size={48}
                        strokeWidth={1.2}
                        className={styles.merchIcon}
                      />
                    )}
                  </div>
                  <div className={styles.merchName}>
                    <h3>{p.name}</h3>
                    {typeof p.points === "number" && (
                      <span className={styles.merchPoints}>
                        {p.points.toLocaleString("ru-RU")} баллов
                      </span>
                    )}
                  </div>
                </article>
              ))}
            </div>
            <div className={styles.merchNote}>
              <Link to="/shop">Весь магазин →</Link>
            </div>
          </div>
        </section>
      )}

      {/* FAQ — вопросы, неотвеченные выше */}
      <section id="faq" className={styles.faqSection}>
        <div className={styles.sectionInner}>
          <div className={styles.faqGrid}>
            <div>
              <h2 className={styles.titleSerif}>
                Вопросы
                <br />и ответы
              </h2>
            </div>
            <div className={styles.faqList}>
              {questions.map(({ q, a }, i) => (
                <div key={q} className={styles.faqItem}>
                  <h3>
                    <button
                      type="button"
                      aria-expanded={openFaq === i}
                      aria-controls={`faq-panel-${i}`}
                      onClick={() => setOpenFaq(openFaq === i ? null : i)}
                      className={styles.faqQuestion}
                    >
                      {q}
                      <Icon
                        name="chevronDown"
                        size={18}
                        className={`${styles.faqChevron} ${openFaq === i ? styles.faqChevronOpen : ""}`}
                      />
                    </button>
                  </h3>
                  <div
                    id={`faq-panel-${i}`}
                    role="region"
                    hidden={openFaq !== i}
                    className={styles.faqAnswer}
                  >
                    {a}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* CTA — запись на мероприятие (id по смыслу, F28) */}
      <section id="events-cta" className={styles.ctaSection}>
        <div className={styles.ctaInner}>
          <div>
            <h2 className={styles.ctaTitle}>Запись на мероприятие</h2>
            <p className={styles.ctaText}>
              Выберите событие и проверьте условия участия в его карточке.
            </p>
          </div>
          <Link to="/events" className={styles.ctaBtn}>
            Смотреть мероприятия <Icon name="arrowRight" size={17} />
          </Link>
        </div>
      </section>
    </div>
  );
}
