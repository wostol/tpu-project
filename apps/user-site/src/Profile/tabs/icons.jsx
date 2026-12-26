/*
 * Карта штриховых SVG-иконок личного кабинета.
 *
 * Единый визуальный язык: viewBox 24x24, stroke 1.5px, round caps/joins,
 * без заливки (currentcolor). Каждая иконка — React-компонент, принимающий
 * size (по умолчанию 20) и className. Никаких emoji: все ачивки, статусы
 * и типы операций рендерятся только отсюда.
 *
 * Импорт в вкладках: `import { Trophy, Medal, Calendar } from "./icons";`
 */

const baseSvgAttrs = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  focusable: false,
};

const make = (children) => {
  const Icon = ({ size = 20, className, ...rest }) => (
    <svg
      width={size}
      height={size}
      className={className}
      {...baseSvgAttrs}
      {...rest}
    >
      {children}
    </svg>
  );
  return Icon;
};

export const Trophy = make(
  <>
    <path d="M7 4h10v4a5 5 0 0 1-10 0V4Z" />
    <path d="M7 6H4v1a4 4 0 0 0 4 4" />
    <path d="M17 6h3v1a4 4 0 0 1-4 4" />
    <path d="M9.5 17.5h5M12 13v4.5M8 21h8" />
  </>,
);

export const Medal = make(
  <>
    <path d="M7 3h10l-3 5h-4L7 3Z" />
    <circle cx="12" cy="14" r="6" />
    <path d="M12 11.4l1 2 2.2.3-1.6 1.5.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.5 2.2-.3 1-2Z" />
  </>,
);

export const Star = make(
  <path d="M12 3.6l2.5 5.1 5.6.8-4.05 3.95.95 5.55L12 17.4l-5 2.6.95-5.55L3.9 9.5l5.6-.8L12 3.6Z" />,
);

export const Calendar = make(
  <>
    <rect x="3.5" y="5" width="17" height="16" rx="2" />
    <path d="M8 3v4M16 3v4M3.5 10h17" />
  </>,
);

export const Location = make(
  <>
    <path d="M12 21c5-4.5 7-7.8 7-11a7 7 0 1 0-14 0c0 3.2 2 6.5 7 11Z" />
    <circle cx="12" cy="10" r="2.5" />
  </>,
);

export const Clock = make(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5V12l3 1.8" />
  </>,
);

export const Check = make(<path d="m5 12 4.5 4.5L19 7" />);

export const X = make(<path d="M6 6l12 12M18 6 6 18" />);

export const ArrowRight = make(<path d="M4 12h15M13 6l6 6-6 6" />);

/* «← К списку заказов» на странице заказа: зеркальный ArrowRight. */
export const ArrowLeft = make(<path d="M20 12H5M11 6l-6 6 6 6" />);

export const ArrowUpRight = make(<path d="M7 17 17 7M9 7h8v8" />);

export const ChevronRight = make(<path d="m9 6 6 6-6 6" />);

export const ChevronDown = make(<path d="m6 9 6 6 6-6" />);

export const ShoppingBag = make(
  <>
    <path d="M5 8h14l-1 12.5H6L5 8Z" />
    <path d="M9 8V6a3 3 0 0 1 6 0v2" />
  </>,
);

export const Users = make(
  <>
    <circle cx="9" cy="9" r="3" />
    <path d="M3.5 20c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
    <path d="M16 6.2a3 3 0 0 1 0 5.6M17 20c0-2-1-3.5-2.5-4.5" />
  </>,
);

export const Heart = make(
  <path d="M12 20s-7-4.3-9.3-8.5C1 8 2.5 4.5 6 4.5c2 0 3.2 1.2 4 2.2.8-1 2-2.2 4-2.2 3.5 0 5 3.5 3.3 7C21.3 15.7 12 20 12 20Z" />,
);

export const Settings = make(
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 13.5a1.5 1.5 0 0 0 .3 1.6l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.5 1.5 0 0 0-1.6-.3 1.5 1.5 0 0 0-1 1.4V20a2 2 0 0 1-4 0v-.1a1.5 1.5 0 0 0-1-1.4 1.5 1.5 0 0 0-1.6.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.5 1.5 0 0 0 .3-1.6 1.5 1.5 0 0 0-1.4-1H4a2 2 0 0 1 0-4h.1a1.5 1.5 0 0 0 1.4-1 1.5 1.5 0 0 0-.3-1.6l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.5 1.5 0 0 0 1.6.3h0a1.5 1.5 0 0 0 1-1.4V4a2 2 0 0 1 4 0v.1a1.5 1.5 0 0 0 1 1.4h0a1.5 1.5 0 0 0 1.6-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.5 1.5 0 0 0-.3 1.6v0a1.5 1.5 0 0 0 1.4 1H20a2 2 0 0 1 0 4h-.1a1.5 1.5 0 0 0-1.4 1Z" />
  </>,
);

export const Bell = make(
  <>
    <path d="M6 10a6 6 0 1 1 12 0c0 4 1.5 5 2 6H4c.5-1 2-2 2-6Z" />
    <path d="M10 19a2 2 0 0 0 4 0" />
  </>,
);

export const Mail = make(
  <>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </>,
);

export const Lock = make(
  <>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    <path d="M12 15v2" />
  </>,
);

export const Info = make(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 7.6v.4" />
  </>,
);

export const Plus = make(<path d="M12 5v14M5 12h14" />);

export const Minus = make(<path d="M5 12h14" />);

export const Retry = make(
  <>
    <path d="M4 12a8 8 0 1 0 2.3-5.6" />
    <path d="M4 4.5V8h3.5" />
  </>,
);

export const Receipt = make(
  <>
    <path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21V3Z" />
    <path d="M8 8h8M8 12h8M8 16h5" />
  </>,
);

export const Package = make(
  <>
    <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
    <path d="m4 7.5 8 4.5 8-4.5M12 12v9" />
  </>,
);

export const Box = make(
  <>
    <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
    <path d="M3.5 9h17M9 9v11.5" />
  </>,
);

export const Sparkle = make(
  <path d="M12 3l1.8 6.2L20 11l-6.2 1.8L12 19l-1.8-6.2L4 11l6.2-1.8L12 3Z" />,
);

/* Подарок: коробка + лента + бант — «следующая награда» (v6, вместо
   искры-звезды) и призовые акценты. */
export const Gift = make(
  <>
    <rect x="4.5" y="9" width="15" height="11" rx="2" />
    <path d="M4.5 13h15M12 9v11" />
    <path d="M12 9c-1.2-3.2-5.4-3.5-5.4-1.2 0 1.5 3.5 1.2 5.4 1.2Z" />
    <path d="M12 9c1.2-3.2 5.4-3.5 5.4-1.2 0 1.5-3.5 1.2-5.4 1.2Z" />
  </>,
);

export const Tag = make(
  <>
    <path d="M3 7v5l9 9 5-5-9-9H3Z" />
    <circle cx="7.5" cy="7.5" r="1.2" />
  </>,
);

export const ChevronLeft = make(<path d="m15 6-6 6 6 6" />);

export const ArrowDown = make(<path d="M12 4v15M6 13l6 6 6-6" />);

export const ArrowUp = make(<path d="M12 20V5M6 11l6-6 6 6" />);

export const Home = make(
  <>
    <path d="M4 11 12 4l8 7" />
    <path d="M6 10v9h12v-9" />
    <path d="M10 19v-5h4v5" />
  </>,
);

export const Compass = make(
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
  </>,
);

/* B-031: иконки ачивок (ключи Achievement.icon из справочника БД). */
export const GraduationCap = make(
  <>
    <path d="m2.5 9 9-4.5 9 4.5-9 4.5L2.5 9Z" />
    <path d="M6 11.2V15c0 1.6 2.7 3 5.5 3s5.5-1.4 5.5-3v-3.8" />
    <path d="M20.5 9v5" />
  </>,
);

export const BookOpen = make(
  <>
    <path d="M12 6.5C10.5 5 8 4.5 4.5 4.8V18c3.5-.3 6 .2 7.5 1.7 1.5-1.5 4-2 7.5-1.7V4.8C16 4.5 13.5 5 12 6.5Z" />
    <path d="M12 6.5v13.2" />
  </>,
);

export const Flag = make(
  <>
    <path d="M5.5 3.5V21" />
    <path d="M5.5 4.5c3.5-1.8 6.5 1.2 10-.4v8.6c-3.5 1.6-6.5-1.4-10 .4V4.5Z" />
  </>,
);

/* ── Аудит вкладки «Баллы»: глифы типов операций и тулбара ──────────
 * Нейтральные по цвету (ink-10) — оттенок смысла несёт только дельта
 * (§3.3 аудита): корзина/возврат — магазин, кубок/медаль — награда,
 * свисток — участие, кепка — капитан, пульс — зачёт физ-ры. */

export const Cart = make(
  <>
    <path d="M3 5h2.2l2.3 10.6h11.3L21 8H6.3" />
    <circle cx="9.7" cy="19.4" r="1.3" />
    <circle cx="16.6" cy="19.4" r="1.3" />
  </>,
);

export const Whistle = make(
  <>
    <circle cx="10" cy="14" r="5" />
    <path d="M14 10.4 21 9v5l-6.6-.6" />
  </>,
);

export const Cap = make(
  <>
    <path d="M4 14a8 8 0 0 1 16 0" />
    <path d="M13 14v-3h8v3a4 4 0 0 1-4 4h-4v-4Z" />
  </>,
);

export const Undo = make(
  <>
    <path d="M8 5 4 9l4 4" />
    <path d="M4 9h9.5a6.5 6.5 0 0 1 0 13H8" />
  </>,
);

export const Activity = make(<path d="M3 12h4l2.5-6.5 4.5 13L16.5 12H21" />);

export const Download = make(
  <>
    <path d="M12 4v10" />
    <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
    <path d="M4.5 19.5h15" />
  </>,
);

export const Search = make(
  <>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4.5 4.5" />
  </>,
);
