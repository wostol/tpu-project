import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./Footer.css";
import logo from "../../image/lionsib.svg";

/* ================= контент подвала (единая точка правки) ================= */

const BRAND_TITLE = "Спортклуб ТПУ";
const BRAND_SUBTITLE = "Программа лояльности";
/* Слоган клуба (запрос владельца 22.12): «Семья, а не просто спортклуб» —
   заменяет старую миссию-абзац; короткая фраза, роль — присутствие бренда. */
const BRAND_SLOGAN = "Семья, а не просто спортклуб";

const SOCIALS = [
  {
    key: "vk",
    label: "Сообщество «Сибирские львы» во ВКонтакте",
    href: "https://vk.com/sib_lions",
    icon: "vk",
  },
  {
    key: "tg",
    label: "Телеграм-канал «Сибирские львы»",
    href: "https://t.me/sib_lions",
    icon: "telegram",
  },
  {
    key: "yt",
    label: "Видеоканал «Сибирские львы»",
    href: "https://www.youtube.com/@sib_lions",
    icon: "youtube",
  },
];

const VK_HASHTAG_URL =
  "https://vk.com/search?c%5Bsection%5D=statuses&c%5Bq%5D=%23siblions";

const UTILITY_LINKS = [
  { label: "Личный кабинет", to: "/profile" },
  { label: "Правила", to: "/levels" },
  { label: "Регламент", to: "/levels#reglament-title" },
  { label: "Контакты", to: "#footer-contacts" },
];

/*
Зона 2 — три навигационные колонки с разделителями-волосами.
Элемент колонки: { label, to } — роутер-ссылка,
{ label, href } — внешняя (mailto/tel/http),
{ label, text: true } — справочный текст без ссылки (адрес).
anchor — id-якорь колонки, куда скроллит утилитарная ссылка «Контакты».
*/
const NAV_COLUMNS = [
  {
    key: "club",
    title: "Клуб",
    links: [
      { label: "О программе", to: "/levels" },
      { label: "Уровни", to: "/levels#levels-table" },
      { label: "Достижения", to: "/profile?tab=achievements" },
      { label: "Мероприятия", to: "/events" },
    ],
  },
  {
    key: "shop",
    title: "Магазин и баллы",
    links: [
      { label: "Каталог", to: "/shop" },
      { label: "Как копить/тратить", to: "/levels#how-to" },
      { label: "Заказы", to: "/profile?tab=orders" },
      { label: "Избранное", to: "/favorites" },
    ],
  },
  {
    key: "contacts",
    title: "Контакты и поддержка",
    anchor: "footer-contacts",
    links: [
      { label: "sportclub@tpu.ru", href: "mailto:sportclub@tpu.ru" },
      { label: "+7 (3822) 60-99-05", href: "tel:+73822609905" },
      { label: "г. Томск, пр. Ленина, 30", text: true },
      /* FAQ ведёт на блок «Вопросы и ответы» главной страницы (/#faq) —
         отдельного маршрута /faq в приложении нет. */
      { label: "Вопросы и ответы", to: "/#faq" },
    ],
  },
];

const LEGAL_COPY = "© 2026 НИ ТПУ · Спортклуб «Сибирские Львы»";
const MATERIALS_NOTE =
  "При использовании материалов активная ссылка на источник обязательна.";
const REPORT_EMAIL = "sportclub@tpu.ru";

/* ================= хуки ================= */

const useMediaQuery = (query) => {
  const [matches, setMatches] = useState(
    () => typeof window !== "undefined" && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = (e) => setMatches(e.matches);
    setMatches(mql.matches);
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [query]);
  return matches;
};

const useReveal = (ref) => {
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.classList.add("js");
    if (!("IntersectionObserver" in window)) {
      node.classList.add("is-visible");
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            node.classList.add("is-visible");
            io.disconnect();
          }
        });
      },
      { threshold: 0.08 },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [ref]);
};

/* Ctrl+Enter с выделенным текстом → письмо в спортклуб (фича портала ТПУ). */
const useReportError = () => {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (!e.ctrlKey || e.key !== "Enter") return;
      const selection = window.getSelection
        ? window.getSelection().toString().trim()
        : "";
      if (!selection) return;
      const subject = encodeURIComponent(
        "Сообщение об ошибке на сайте Спортклуба ТПУ",
      );
      const body = encodeURIComponent(
        `Адрес страницы: ${window.location.href}\nВыделенный фрагмент: «${selection}»`,
      );
      window.location.href = `mailto:${REPORT_EMAIL}?subject=${subject}&body=${body}`;
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
};

/* ================= иконки соцсетей ================= */

const SocialIcon = ({ name }) => {
  if (name === "vk")
    return (
      /* современная монограмма VK (буквенный знак, не устаревшая «волна») */
      <svg className="social-svg" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M2.2 6.4h2.5l2.1 6.9 2.1-6.9h2.4L7.9 17.6H5.6L2.2 6.4zm10.2 0h2.4v4.5l3.6-4.5h2.9l-4 4.9 4.3 6.3h-2.9l-3-4.6-.9 1.1v3.5h-2.4V6.4z"
        />
      </svg>
    );
  if (name === "telegram")
    return (
      <svg className="social-svg" viewBox="0 0 24 24" aria-hidden="true">
        <path
          fill="currentColor"
          d="M9.78 18.65l.28-4.23 7.68-6.92c.34-.31-.07-.46-.52-.19L7.74 13.3 3.64 12c-.88-.25-.89-.86.2-1.3l15.97-6.16c.73-.33 1.43.18 1.15 1.3l-2.72 12.81c-.19.91-.74 1.13-1.5.71L12.6 16.3l-1.99 1.93c-.23.23-.42.42-.83.42z"
        />
      </svg>
    );
  return (
    <svg className="social-svg" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31 31 0 0 0 0 12a31 31 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31 31 0 0 0 24 12a31 31 0 0 0-.5-5.8zM9.5 15.5v-7l6.3 3.5-6.3 3.5z"
      />
    </svg>
  );
};

/* ================= подкомпоненты ================= */

const Chevron = () => (
  <svg className="acc-chevron" viewBox="0 0 16 16" aria-hidden="true">
    <path
      d="M3 6l5 5 5-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/*
Колонка навигации: на десктопе — обычный заголовок + список,
на мобильных — аккордеон (кликабелен весь ряд).
*/
const NavColumn = ({
  id,
  anchorId,
  title,
  isMobile,
  open,
  onToggle,
  links,
  className = "",
}) => (
  <section id={anchorId} className={`footer-col ${className}`.trim()}>
    {isMobile ? (
      <button
        type="button"
        id={`${id}-head`}
        className="footer-col-head acc-head"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onClick={onToggle}
      >
        <span className="footer-col-title">{title}</span>
        <Chevron />
      </button>
    ) : (
      <h2 className="footer-col-head">
        <span className="footer-col-title">{title}</span>
      </h2>
    )}
    <div
      id={`${id}-panel`}
      className={`acc-panel${open || !isMobile ? " open" : ""}`}
      role={isMobile ? "region" : undefined}
      aria-labelledby={isMobile ? `${id}-head` : undefined}
    >
      <div className="acc-inner">
        <ul className="footer-col-list">
          {links.map((link) => (
            <li key={link.label}>
              {link.text ? (
                <address className="footer-address">{link.label}</address>
              ) : link.href ? (
                <a
                  href={link.href}
                  className="footer-link"
                  target={link.href.startsWith("http") ? "_blank" : undefined}
                  rel={
                    link.href.startsWith("http")
                      ? "noopener noreferrer"
                      : undefined
                  }
                >
                  {link.label}
                </a>
              ) : link.to.startsWith("#") ? (
                <a href={link.to} className="footer-link">
                  {link.label}
                </a>
              ) : (
                <Link to={link.to} className="footer-link">
                  {link.label}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  </section>
);

const BackToTop = ({ enabled }) => {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!enabled) {
      setVisible(false);
      return;
    }
    let tick = false;
    const onScroll = () => {
      if (tick) return;
      tick = true;
      requestAnimationFrame(() => {
        setVisible(window.scrollY > 600);
        tick = false;
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [enabled]);
  const scrollTop = () => {
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
  };
  return (
    <button
      type="button"
      className={`footer-totop${visible ? " is-visible" : ""}`}
      onClick={scrollTop}
      aria-label="Наверх"
      tabIndex={visible ? 0 : -1}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path
          d="M8 13V3M3.5 7.5L8 3l4.5 4.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
};

/* ================= Footer ================= */

const Footer = () => {
  const rootRef = useRef(null);
  /* 768 — канонический брейкпоинт (DESIGN.md §4.3); совпадает с шапкой:
     аккордеоны и drawer переключаются на одной ширине */
  const isMobile = useMediaQuery("(max-width: 768px)");
  const [open, setOpen] = useState({
    club: false,
    shop: false,
    contacts: false,
  });
  useReveal(rootRef);
  useReportError();
  const toggle = (key) => setOpen((s) => ({ ...s, [key]: !s[key] }));

  return (
    <footer className="footer" ref={rootRef}>
      <div className="footer-container">
        {/* ========== ЗОНА 1: бренд слева + утилитарный ряд справа ========== */}
        <div className="footer-zone footer-zone-brand reveal">
          <div className="footer-brand-left">
            <Link
              to="/"
              className="footer-brand-link"
              aria-label="Спортклуб ТПУ — на главную"
            >
              <img src={logo} alt="" className="footer-logo" />
              <span className="footer-brand-text">
                <span className="footer-brand-title">{BRAND_TITLE}</span>
                <span className="footer-brand-sub">{BRAND_SUBTITLE}</span>
              </span>
            </Link>
            <p className="footer-slogan">{BRAND_SLOGAN}</p>
          </div>
          <nav className="footer-utility" aria-label="Служебные ссылки">
            {UTILITY_LINKS.map((link, i) => (
              <span key={link.label} className="footer-utility-item">
                {link.to.startsWith("#") ? (
                  <a href={link.to} className="footer-link footer-utility-link">
                    {link.label}
                  </a>
                ) : (
                  <Link
                    to={link.to}
                    className="footer-link footer-utility-link"
                  >
                    {link.label}
                  </Link>
                )}
                {i < UTILITY_LINKS.length - 1 && (
                  <span className="footer-utility-sep" aria-hidden="true">
                    ·
                  </span>
                )}
              </span>
            ))}
          </nav>
        </div>

        <div className="footer-divider" aria-hidden="true" />

        {/* ========== ЗОНА 2: три навигационные колонки ========== */}
        <div className="footer-zone footer-zone-nav">
          {NAV_COLUMNS.map((col, i) => (
            <NavColumn
              key={col.key}
              id={`fc-${col.key}`}
              anchorId={col.anchor}
              title={col.title}
              isMobile={isMobile}
              open={open[col.key]}
              onToggle={() => toggle(col.key)}
              links={col.links}
              className={`reveal reveal-d${i + 1} fc-${col.key}`}
            />
          ))}
        </div>

        <div className="footer-divider" aria-hidden="true" />

        {/* ========== ЗОНА 3: правовой блок ========== */}
        <div className="footer-zone footer-zone-legal reveal">
          <p className="copyright">{LEGAL_COPY}</p>
          <nav className="footer-legal" aria-label="Правовая информация">
            <Link to="/privacy" className="footer-link footer-legal-link">
              Политика конфиденциальности
            </Link>
            <Link to="/consent" className="footer-link footer-legal-link">
              Согласие на обработку персональных данных
            </Link>
          </nav>
          <p className="footer-materials-note">{MATERIALS_NOTE}</p>
        </div>

        <div className="footer-divider" aria-hidden="true" />

        {/* ========== ЗОНА 4: соцсети + хештег ========== */}
        <div className="footer-zone footer-zone-social reveal">
          <div className="footer-social">
            {SOCIALS.map((social) => (
              <a
                key={social.key}
                href={social.href}
                target="_blank"
                rel="noopener noreferrer"
                className="social-link"
                aria-label={social.label}
              >
                <SocialIcon name={social.icon} />
              </a>
            ))}
            <a
              href={VK_HASHTAG_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="footer-link footer-hashtag"
              aria-label="Сообщения с хештегом #siblions во ВКонтакте"
            >
              #siblions
            </a>
          </div>
        </div>
      </div>
      <BackToTop enabled={isMobile} />
    </footer>
  );
};

export default Footer;
