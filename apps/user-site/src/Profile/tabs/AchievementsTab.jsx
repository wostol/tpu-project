import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./AchievementsTab.module.css";
import LevelLadder from "./LevelLadder";
import { useProfileData } from "../ProfileDataContext";
import { apiRequest } from "../../auth/apiClient";
import { ArrowUpRight, Check, ChevronDown, X } from "./icons";
import useTabEntrance from "./useTabEntrance";
import { TrophyForm } from "./TrophyForms";
import {
  currentSeason,
  nextSeasonAfter,
  pluralizeNoun,
  prevSeasonBefore,
  seasonOfDate,
  seasonOfSemesterCode,
  seasonRows,
} from "./trophySeasons";

/*
 * Вкладка «Трофеи» — ПОЛКА ТРОФЕЕВ (спека полки B-031 + аудит вкладки).
 *
 * Полка — единственное место, где видна вся коллекция целиком: она сама
 * есть каталог (отдельная страница «все ачивки» не делается — дубль врёт,
 * если контуры на полке и список на странице разъедутся).
 *
 * АУДИТ v9 — что изменено (по корневой причине, не по симптомам):
 *
 *   §1.1 ЗВАНИЯ-КУБКИ УДАЛЕНЫ ИЗ ПОЛКИ (решение D15 плана БД): звание —
 *       факт перехода уровня (AwardedPrize/LevelHistory), его дом — тропа
 *       «Путь сибирского льва» над полкой. Раньше кубки званий стояли и
 *       на тропе, и здесь — два представления, гарантированный дрейф
 *       состояний («Серебряный лев» с датой, но пустым контуром).
 *   §1.2 «ЦЕЛИ НАВСЕГДА» — секция ВЕРХНЕГО УРОВНЯ между текущим сезоном
 *       и историей: свой счётчик «X из Y», явный разделитель «вне
 *       сезонов». Сезонные ряды считают ТОЛЬКО сезонные — ни одна дробь
 *       не смешивает скоупы («собрано 0 из 3» в осеннем заголовке
 *       против «3 из 9» у целей навсегда).
 *   §1.3 ШАПКА: «получено N» БЕЗ знаменателя (админ правит каталог —
 *       знаменатель врал бы на следующий день) + строка-пояснение, что
 *       звания — на тропе: счётчик трофеев не путается с «Освоено X
 *       из Y» лестницы уровней.
 *   §1.4 ЛЕСТНИЦА ЦЕЛЕЙ ПРОРЕЖЕНА: старты первый → 10 → 20, победы
 *       первая → 5 → 10, вершина — Кубок турнира; числа ЦИФРАМИ
 *       (сид бэкенда и фолбэк-каталог зеркалят друг друга).
 *   §2   МАППИНГ ПО КОДУ: title/tagline/остаток/статус одной карточки
 *       принадлежат одному id (витрина отдаёт прогресс в строке своей
 *         ачивки); remaining = max(0, target − current), склонение —
 *       единый хелпер pluralizeNoun.
 *   §3   ОДНА ГРАММАТИКА «получено/цель»: получено = полный силуэт
 *       формой своей заслуги + бейдж-галочка + дата получения; цель =
 *       outline той же формы + пунктирное основание «место
 *       зарезервировано» + «осталось N» (без даты). Цвет предмета —
 *       Achievement.color, не ручные константы.
 *   §4   КАРТОЧКА = 3 СТРОКИ: название · таглайн (одна строка) ·
 *       статус (дата или «осталось N»). Полное условие — только в
 *       drawer; обрезка посреди слова невозможна физически. Контраст
 *       подписей ≥ 4.5:1; на каждой карточке aria-label с полным
 *       статусом.
 *
 * Наследие спеки полки (без изменений):
 *   • РЯДЫ = СЕЗОНЫ, сверху вниз от текущего. Границы — зеркало
 *     shared/semester.ts: ИЮЛЬ И АВГУСТ — в весеннем сезоне (весна =
 *     1 февр. — 31 авг., осень = 1 сент. — 31 янв.); ряда «Лето» нет.
 *   • Прошлые сезоны — только ПОЛУЧЕННЫЕ предметы (летопись), ряд без
 *     заработанного не показывается; внизу — бледная строка «Цели
 *     {следующего сезона} объявятся».
 *   • Текущий сезон — сезонные факты + сезонные контуры («сгорят с
 *     концом сезона»). Сезонная цель, собранная в прошлом семестре,
 *     переоткрывается контуром в текущем ряду (предмет один, ряда два).
 *   • ПРЕДМЕТ = силуэт Achievement.form (кубок/медаль/значок/грамота);
 *     высота = вес заслуги, ряд выровнен по планке снизу.
 *   • «Клуб открыт» — founding-грамота: полка новичка существует с
 *     первого дня.
 *   • ГОДОВОЙ ФИЛЬТР: учебные годы («2025/26»…) — полка длиннее двух
 *     лет не превращается в простыню.
 *   • БЕЗ АЧИВОК ЗА УЧЁБУ (category !== "study"), без полосок и
 *     процентов (прогресс живёт в кольце профиля и на тропе).
 *   • зелёный — только валюта: галочка статуса — navy.
 *
 * Данные: витрина GET /profile/achievements (справочник + прогресс,
 * лениво) + факты из контекста профиля (/profile/me: achievements — все
 * выдачи, включая сезонные прошлых семестров). levelHistory/уровни
 * полкой больше не читаются (§1.1) — только тропой выше.
 */

/* ── Формат даты таблички: «21 сент.» / «21 сент. 2025» (не текущий год) ── */
const MONTHS_SHORT = [
  "янв.",
  "февр.",
  "марта",
  "апр.",
  "мая",
  "июня",
  "июля",
  "авг.",
  "сент.",
  "окт.",
  "нояб.",
  "дек.",
];

const plateDate = (iso) => {
  const d = new Date(iso);
  if (!iso || Number.isNaN(d.getTime())) return "";
  const base = `${d.getDate()} ${MONTHS_SHORT[d.getMonth()]}`;
  return d.getFullYear() !== new Date().getFullYear()
    ? `${base} ${d.getFullYear()}`
    : base;
};

/* Слово близости по правилу: «осталось 4 старта / 5 побед». */
const LEFT_NOUNS = {
  ATTENDED_EVENTS: ["старт", "старта", "стартов"],
  WINNER_COUNT: ["победа", "победы", "побед"],
  PODIUM_COUNT: ["призовое место", "призовых места", "призовых мест"],
  TOP_WINNER_COUNT: [
    "победа в топ-турнире",
    "победы в топ-турнире",
    "побед в топ-турнире",
  ],
  SEASON_ATTENDED: ["старт в сезоне", "старта в сезоне", "стартов в сезоне"],
};

const leftText = (progress, rule) => {
  if (!progress) return "";
  /* §2: остаток от СВОЕЙ цели, клэмп — отрицательных не бывает */
  const target = Number(progress.target);
  const left = Math.max(0, target - Number(progress.current));
  if (!Number.isFinite(left) || left <= 0) return "";
  const nouns = LEFT_NOUNS[rule];
  if (!nouns) return "";
  return `осталось ${left} ${pluralizeNoun(left, nouns)}`;
};

/* Сводка ряда: «2 кубка · 1 медаль» — по формам стоящих предметов. */
const FORM_NOUNS = {
  cup: ["кубок", "кубка", "кубков"],
  medal: ["медаль", "медали", "медалей"],
  badge: ["значок", "значка", "значков"],
  plaque: ["грамота", "грамоты", "грамот"],
};

const summarizeForms = (items) => {
  const counts = { cup: 0, medal: 0, badge: 0, plaque: 0 };
  items.forEach((i) => {
    if (i.earned && counts[i.form] !== undefined) counts[i.form] += 1;
  });
  return Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([form, n]) => `${n} ${pluralizeNoun(n, FORM_NOUNS[form])}`)
    .join(" · ");
};

/*
 * Учебный год сезона: осень N + весна N+1 — один учебный год «N/N+1»
 * (июль–август уже в весне — год не «перетекает» в следующий). Годовой
 * фильтр полки группирует ряды-сезоны именно так.
 */
export const academicYearOfSeason = (season) => {
  if (!season) return null;
  const start = season.kind === "autumn" ? season.year : season.year - 1;
  return {
    key: `ay_${start}`,
    label: `${start}/${String((start + 1) % 100).padStart(2, "0")}`,
    order: start,
  };
};

/* ── Фронтовый фолбэк-каталог (зеркало сида бэкенда; без прогресса) ───────
 * §1.4: лестница целей — старты первый → 10 → 20, победы первая → 5 →
 * 10, вершина — Кубок турнира; числа цифрами. */
const FALLBACK_CATALOG = [
  {
    code: "club_open",
    title: "Клуб открыт",
    description:
      "Регистрация в программе «Сибирские Львы» — полка начинается с этой грамоты.",
    tagline: "Полка началась в день регистрации",
    form: "plaque",
    color: "#003466",
    seasonal: false,
    rule: "REACHED_LEVEL",
    category: "activity",
  },
  {
    code: "activity_first_finish",
    title: "Первый финиш",
    description: "Финишируй в любом старте клуба — с этого начинается полка.",
    tagline: "Первый старт в карьере",
    form: "badge",
    color: "#c07a00",
    seasonal: false,
    rule: "ATTENDED_EVENTS",
    category: "activity",
  },
  {
    code: "activity_first_podium",
    title: "Первый подиум",
    description:
      "Попади в тройку призёров любого турнира — первое призовое место.",
    tagline: "Первое призовое место",
    form: "medal",
    color: "#c07a00",
    seasonal: false,
    rule: "PODIUM_COUNT",
    category: "activity",
  },
  {
    code: "activity_first_win",
    title: "Первая победа",
    description: "Финишируй первым в любом турнире клуба.",
    tagline: "Первая победа в карьере",
    form: "medal",
    color: "#d4a017",
    seasonal: false,
    rule: "WINNER_COUNT",
    category: "activity",
  },
  {
    code: "activity_starts_10",
    title: "10 стартов",
    description: "Десять финишированных стартов за всё время — набор хода.",
    tagline: "Серия: 10 стартов",
    form: "badge",
    color: "#c07a00",
    seasonal: false,
    rule: "ATTENDED_EVENTS",
    category: "activity",
  },
  {
    code: "activity_starts_20",
    title: "20 стартов",
    description:
      "Двадцать финишированных стартов за всё время — железная регулярность.",
    tagline: "Серия: 20 стартов",
    form: "badge",
    color: "#c07a00",
    seasonal: false,
    rule: "ATTENDED_EVENTS",
    category: "activity",
  },
  {
    code: "activity_wins_5",
    title: "5 побед",
    description: "Пять первых мест в протоколах за всё время.",
    tagline: "5 первых мест",
    form: "medal",
    color: "#d4a017",
    seasonal: false,
    rule: "WINNER_COUNT",
    category: "activity",
  },
  {
    code: "activity_wins_10",
    title: "10 побед",
    description: "Десять первых мест за всё время — путь чемпиона клуба.",
    tagline: "10 первых мест",
    form: "medal",
    color: "#d4a017",
    seasonal: false,
    rule: "WINNER_COUNT",
    category: "activity",
  },
  {
    code: "activity_cup_major",
    title: "Кубок турнира",
    description:
      "Победи в топ-турнире клуба — межуниверситетском чемпионате или спартакиаде.",
    tagline: "Победа в топ-турнире",
    form: "cup",
    color: "#003466",
    seasonal: false,
    rule: "TOP_WINNER_COUNT",
    category: "activity",
  },
  {
    code: "season_champion",
    title: "Чемпион сезона",
    description:
      "Лучший по очкам зачёта семестра. Кубок вручается по итогам сезона.",
    tagline: "Лучший зачёт сезона",
    form: "cup",
    color: "#003466",
    seasonal: true,
    rule: "MANUAL",
    category: "activity",
  },
  {
    code: "season_series_6",
    title: "Серия: 6 стартов в сезоне",
    description:
      "Сделай шесть стартов за один семестр — значок сгорит с концом сезона.",
    tagline: "6 стартов за семестр",
    form: "badge",
    color: "#c07a00",
    seasonal: true,
    rule: "SEASON_ATTENDED",
    category: "activity",
  },
  {
    code: "season_grit",
    title: "Волевой приз",
    description:
      "Займи призовое место в старте, следующем за проигранным, — награда за характер.",
    tagline: "Возврат на подиум",
    form: "medal",
    color: "#c07a00",
    seasonal: true,
    rule: "MANUAL",
    category: "activity",
  },
];

/* Фильтры коллекции: порядок сегментов контрола. */
const FILTERS = [
  { key: "all", label: "Все" },
  { key: "earned", label: "Полученные" },
  { key: "goals", label: "Цели" },
];

/* ── Один предмет полки: слот с силуэтом и табличкой-подставкой ──────────
 * §3+§4: грамматика одна. Получено — полный силуэт + бейдж-галочка
 * (navy: зелёный — только валюта) + дата. Цель — outline с пунктирным
 * основанием + «осталось N» (даты у цели нет). Карточка = 3 строки:
 * название · таглайн (одна строка) · статус; полное условие — в drawer. */
const TrophySlot = ({ item, onOpen }) => {
  const aria = item.earned
    ? `${item.title}, получено${item.dateText ? ` ${item.dateText}` : ""}`
    : `${item.title}, не получено${item.leftText ? `, ${item.leftText}` : ""}`;
  return (
    <button
      type="button"
      className={`${styles.slot} ${item.earned ? "" : styles.slotContour}`}
      onClick={onOpen}
      aria-label={aria}
    >
      <span className={styles.slotFigure}>
        <TrophyForm
          form={item.form}
          category={item.category}
          color={item.color}
          earned={item.earned}
        />
        {item.earned && (
          <span className={styles.slotCheck} aria-hidden="true">
            <Check size={11} />
          </span>
        )}
      </span>
      <span className={styles.slotPlate}>
        <span className={styles.slotTitle}>{item.title}</span>
        <span className={styles.slotTagline}>{item.taglineText}</span>
        <span className={item.earned ? styles.slotDate : styles.slotGoal}>
          {item.earned ? item.dateText || "получено" : item.leftText || "цель"}
        </span>
      </span>
    </button>
  );
};

/* ── Подполка текущего сезона: «Этот сезон» (сезонные цели). ─────────── */
const SubShelf = ({ label, hint, items, onOpen }) =>
  items.length === 0 ? null : (
    <div className={styles.subShelf}>
      <div className={styles.subShelfHead}>
        <span className={styles.subShelfLabel}>{label}</span>
        {hint && <span className={styles.subShelfHint}>{hint}</span>}
      </div>
      <div className={styles.plankRow}>
        {items.map((item) => (
          <TrophySlot key={item.key} item={item} onOpen={() => onOpen(item)} />
        ))}
      </div>
    </div>
  );

/* ── Drawer: полное условие + связки + CTA «к афише». ───────────────────── */
const TrophyDrawer = ({ item, onClose }) => {
  const closeRef = useRef(null);

  /* Панель считается ОТ НИЗА ШАПКИ САЙТА: sticky-шапка (z-index 1000)
   * раньше срезала верх фиксированной панели — крестик и шапка контента
   * уходили под неё. Замеряем РЕАЛЬНУЮ высоту шапки (компакт-режим
   * скролла — 64px вместо 76px) и держим var --drawer-top; высота
   * панели = окно минус шапка. Скролл страницы за панелью залочен. */
  useEffect(() => {
    const header =
      document.querySelector(".header") ||
      document.querySelector("header.sticky, header");
    const applyTop = () => {
      const h = header ? Math.round(header.getBoundingClientRect().height) : 76;
      document.documentElement.style.setProperty(
        "--drawer-top",
        `${Math.max(40, h)}px`,
      );
    };
    applyTop();
    let ro = null;
    if (header && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(applyTop);
      ro.observe(header);
    }
    window.addEventListener("resize", applyTop);

    /* Стоп скролла страницы «заморозкой»: body → position:fixed с топом
     * −scrollY — контент физически не может скроллиться (это не зависит
     * от капризов композиторного колеса — проверено на превью-стенде:
     * html+body overflow:hidden пропускает цепочку колеса к корню).
     * Шапка сайта на время панели переводится в fixed top:0 — остаётся
     * ВИДИМОЙ над панелью (её место в замороженном потоке уезжает вверх).
     * Компенсация ширины скроллбара — без дёргания. */
    const y = window.scrollY;
    const body = document.body;
    const prevBodyStyle = body.getAttribute("style") || "";
    const prevHeaderStyle = header ? header.getAttribute("style") || "" : "";
    const gap = window.innerWidth - document.documentElement.clientWidth;
    body.style.position = "fixed";
    body.style.top = `${-y}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    if (gap > 0) body.style.paddingRight = `${gap}px`;
    if (header) {
      header.style.position = "fixed";
      header.style.top = "0";
      header.style.left = "0";
      header.style.right = "0";
      header.style.zIndex = "1000";
    }

    return () => {
      body.setAttribute("style", prevBodyStyle);
      if (header) header.setAttribute("style", prevHeaderStyle);
      window.scrollTo(0, y);
      window.removeEventListener("resize", applyTop);
      if (ro) ro.disconnect();
      document.documentElement.style.removeProperty("--drawer-top");
    };
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  /* фокус — на кнопке закрытия (первый интерактивный элемент панели,
   * канон модалки): Enter закрывает, стрелки листают панель, а скролл-
   * цепочка колеса не уходит в документ. */
  useEffect(() => {
    closeRef.current?.focus?.();
  }, []);

  return (
    <>
      <div
        className={styles.drawerOverlay}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-label={`${item.title}: подробности`}
      >
        <button
          ref={closeRef}
          type="button"
          className={styles.drawerClose}
          onClick={onClose}
          aria-label="Закрыть"
        >
          <X size={16} />
        </button>
        <span className={styles.drawerFigure}>
          <TrophyForm
            form={item.form}
            category={item.category}
            color={item.color}
            earned={item.earned}
          />
        </span>
        <h4 className={styles.drawerTitle}>{item.title}</h4>
        {item.taglineText && (
          <p className={styles.drawerTagline}>{item.taglineText}</p>
        )}
        <p className={styles.drawerMeta}>
          {item.earned
            ? [item.dateText, item.seasonTitle].filter(Boolean).join(" · ")
            : item.seasonTitle || "Цель"}
        </p>
        <p className={styles.drawerDescription}>{item.description}</p>
        {item.leftText && <p className={styles.drawerLeft}>{item.leftText}</p>}
        {item.seasonal && !item.earned && (
          <p className={styles.drawerBurn}>Сгорит с концом сезона</p>
        )}
        {!item.earned && (
          <Link to="/events" className={styles.drawerCta}>
            К афише
            <ArrowUpRight size={13} />
          </Link>
        )}
      </aside>
    </>
  );
};

/* ── Скелетон полки, пока грузится витрина. ─────────────────────────────── */
const ShelfSkeleton = () => (
  <div className={styles.shelfSkeleton} aria-hidden="true">
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <div key={i} className={styles.shelfSkeletonCell}>
        <span className={`${styles.skeleton} ${styles.shelfSkeletonForm}`} />
        <span className={`${styles.skeleton} ${styles.shelfSkeletonPlate}`} />
      </div>
    ))}
  </div>
);

const AchievementsTab = () => {
  const entranceRef = useTabEntrance();
  const { achievements: profileFacts } = useProfileData();

  /* Витрина достижений (GET /profile/achievements, B-031) — лениво:
   * грузится только при открытой вкладке. Пустой ответ/сбой сети — ниже
   * сработает фолбэк на фронтовый каталог (§1.1: без кубков уровней). */
  const [showcase, setShowcase] = useState(null);
  const [showcaseLoading, setShowcaseLoading] = useState(true);
  const [filter, setFilter] = useState("all"); // all | earned | goals
  const [year, setYear] = useState("all"); // 'all' | 'ay_2026' (уч. год)
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiRequest("/profile/achievements");
        if (!cancelled)
          setShowcase(Array.isArray(data) && data.length > 0 ? data : null);
      } catch {
        if (!cancelled) setShowcase(null);
      } finally {
        if (!cancelled) setShowcaseLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const hasShowcase = showcase !== null;

  /* Справочник по кодам: витрина или фронтовый фолбэк (зеркало сида). */
  const catalogByCode = useMemo(() => {
    const map = new Map();
    const list = hasShowcase ? showcase : FALLBACK_CATALOG;
    list.forEach((a) => map.set(a.code, a));
    return map;
  }, [hasShowcase, showcase]);

  /* Факты ачивок (тело предмета): /profile/me список + справочник. */
  const earnedAchievementItems = useMemo(() => {
    const facts = Array.isArray(profileFacts) ? profileFacts : [];
    const result = [];
    for (const fact of facts) {
      const ach = catalogByCode.get(fact.code);
      if (!ach) continue; // код не из нашего каталога (старые коды)
      if (ach.category === "study") continue; // страховка: учёба вне полки
      result.push({
        key: `ach-${fact.code}-${fact.awardedAt ?? ""}`,
        code: fact.code,
        title: ach.title,
        taglineText: ach.tagline || "",
        description: ach.description,
        form: ach.form,
        category: ach.category,
        color: ach.color,
        earned: true,
        seasonal: !!ach.seasonal,
        semester: fact.semester || null,
        awardedAt: fact.awardedAt,
        dateText: plateDate(fact.awardedAt),
        inviteText: "",
        leftText: "",
      });
    }
    /* Страховка от рассинхрона /me ↔ витрины: выдача могла случиться
     * между загрузками (синк запускается лениво при открытии витрины).
     * Предмет, который витрина считает achieved, обязан стоять на полке. */
    if (hasShowcase) {
      const known = new Set(result.map((r) => r.code));
      for (const ach of showcase) {
        if (!ach.achieved || known.has(ach.code)) continue;
        if (ach.category === "study") continue;
        result.push({
          key: `ach-${ach.code}-${ach.awardedAt ?? ""}`,
          code: ach.code,
          title: ach.title,
          taglineText: ach.tagline || "",
          description: ach.description,
          form: ach.form,
          category: ach.category,
          color: ach.color,
          earned: true,
          seasonal: !!ach.seasonal,
          semester: ach.semester || null,
          awardedAt: ach.awardedAt,
          dateText: plateDate(ach.awardedAt),
          inviteText: "",
          leftText: "",
        });
        known.add(ach.code);
      }
    }
    /* Новичок без фактов: founding-грамота «Клуб открыт» — полка
     * существует с первого дня, а не пустая доска с призраками. */
    if (result.length === 0) {
      const open = catalogByCode.get("club_open");
      if (open) {
        result.push({
          key: "club-open-founding",
          code: "club_open",
          title: open.title,
          taglineText: open.tagline || "",
          description: open.description,
          form: open.form,
          category: open.category,
          color: open.color,
          earned: true,
          seasonal: false,
          semester: null,
          awardedAt: null,
          dateText: "",
          inviteText: "",
          leftText: "",
        });
      }
    }
    return result;
  }, [profileFacts, catalogByCode, hasShowcase, showcase]);

  /* Контур-цели: пожизненные неполученные + сезонные, не выданные в
   * ТЕКУЩЕМ семестре (контуры прошлых сезонов не показываем — сезон
   * закрыт, слот ушёл в архив). Сезонная цель, собранная в прошлом
   * семестре, переоткрывается контуром текущего сезона: предмет один,
   * ряда два (факт — в своей весне). */
  const contourItems = useMemo(() => {
    const season = currentSeason();
    if (!hasShowcase) {
      /* Фолбэк: без счётчиков активности — контуры без близости. */
      const earnedCodes = new Set(
        (Array.isArray(profileFacts) ? profileFacts : []).map((f) => f.code),
      );
      return FALLBACK_CATALOG.filter((a) => {
        if (a.code === "club_open") return false;
        return !earnedCodes.has(a.code);
      }).map((a) => ({
        key: `contour-${a.code}`,
        code: a.code,
        title: a.title,
        taglineText: a.tagline || "",
        description: a.description,
        form: a.form,
        category: a.category,
        color: a.color,
        earned: false,
        seasonal: !!a.seasonal,
        semester: null,
        awardedAt: null,
        dateText: "",
        inviteText: a.description,
        leftText: "",
        seasonTitle: season.title,
      }));
    }
    const facts = Array.isArray(profileFacts) ? profileFacts : [];
    const earnedCodes = new Set(facts.map((f) => f.code));
    const contours = [];
    for (const ach of showcase) {
      if (ach.achieved || ach.category === "study") continue;
      /* «Клуб открыт» — founding-грамота, всегда факт (синк выдаёт её
       * сразу), контуром не бывает: предмет не должен стоять дважды. */
      if (ach.code === "club_open") continue;
      const already = earnedCodes.has(ach.code);
      /* Сезонная цель, выданная в ТЕКУЩЕМ семестре, — факт (витрина
       * ответила бы achieved); выданная в прошлом — переоткрытый контур. */
      if (already) {
        const awardedThisSeason = facts.some(
          (f) =>
            f.code === ach.code &&
            seasonOfSemesterCode(f.semester)?.key === season.key,
        );
        if (awardedThisSeason) continue;
        if (!ach.seasonal) continue;
      }
      contours.push({
        key: `contour-${ach.code}-${ach.seasonal ? season.key : "forever"}`,
        code: ach.code,
        title: ach.title,
        taglineText: ach.tagline || "",
        description: ach.description,
        form: ach.form,
        category: ach.category,
        color: ach.color,
        earned: false,
        seasonal: !!ach.seasonal,
        semester: null,
        awardedAt: null,
        dateText: "",
        inviteText: ach.description,
        leftText: leftText(ach.progress, ach.rule),
        seasonTitle: season.title,
      });
    }
    return contours;
  }, [hasShowcase, showcase, profileFacts]);

  /* §1.2: скоупы НЕ смешиваются — сезонные в свои ряды, пожизненные в
   * секцию «Цели навсегда» (факты по хронологии, контуры за ними). */
  const seasonalFacts = useMemo(
    () => earnedAchievementItems.filter((i) => i.seasonal),
    [earnedAchievementItems],
  );
  const foreverFacts = useMemo(
    () =>
      earnedAchievementItems
        .filter((i) => !i.seasonal)
        .sort(
          (a, b) => new Date(a.awardedAt || 0) - new Date(b.awardedAt || 0),
        ),
    [earnedAchievementItems],
  );
  const contoursSeasonal = useMemo(
    () => contourItems.filter((i) => i.seasonal),
    [contourItems],
  );
  const contoursForever = useMemo(
    () => contourItems.filter((i) => !i.seasonal),
    [contourItems],
  );

  /* ── Ряды-сезоны полки: только сезонные факты (§1.2). ──────────────── */
  const seasonRowsData = useMemo(() => {
    const season = currentSeason();

    const factWithSeason = (item) => {
      /* У сезонного факта семестр знает ряд лучше даты (легаси summer —
       * та же весна); остальное — по дате выдачи. */
      const s =
        seasonOfSemesterCode(item.semester) || seasonOfDate(item.awardedAt);
      return { ...item, season: s, seasonTitle: s.title };
    };

    const placed = seasonalFacts
      .filter((f) => f.awardedAt)
      .map(factWithSeason)
      .sort((a, b) => new Date(a.awardedAt) - new Date(b.awardedAt));

    /* Факты без даты (founding без /me) — в текущий ряд. */
    const undated = seasonalFacts
      .filter((f) => !f.awardedAt)
      .map((i) => ({ ...i, season, seasonTitle: season.title }));

    /* Ранняя граница полки: идём вниз от текущего сезона до последнего
     * сезона с сезонными фактами. */
    const factKeys = new Set(placed.map((f) => f.season.key));
    let earliest = null;
    let cursor = season;
    for (let i = 0; i < 24; i += 1) {
      if (factKeys.has(cursor.key)) earliest = cursor;
      const prev = prevSeasonBefore(cursor);
      if (!prev) break;
      cursor = prev;
    }

    const list = seasonRows(earliest?.key);

    const factBuckets = new Map();
    for (const item of [...placed, ...undated]) {
      const bucket = factBuckets.get(item.season.key) ?? [];
      bucket.push(item);
      factBuckets.set(item.season.key, bucket);
    }

    const currentSeasonalFacts = placed
      .filter((f) => f.season.key === season.key)
      .concat(undated);

    const currentSolid = currentSeasonalFacts.length;
    const currentTotal = currentSolid + contoursSeasonal.length;

    const rows = list.map((rowSeason) => {
      const isCurrent = rowSeason.key === season.key;
      if (isCurrent) {
        return {
          season: rowSeason,
          isCurrent: true,
          items: currentSeasonalFacts,
          thisSeasonItems: [...currentSeasonalFacts, ...contoursSeasonal],
          summary:
            currentTotal > 0
              ? `собрано ${currentSolid} из ${currentTotal}`
              : "",
        };
      }
      const items = factBuckets.get(rowSeason.key) ?? [];
      return {
        season: rowSeason,
        isCurrent: false,
        items,
        summary: summarizeForms(items),
      };
    });

    /* Прошлые ряды без фактов не показываем. */
    return { rows: rows.filter((r) => r.isCurrent || r.items.length > 0) };
  }, [seasonalFacts, contoursSeasonal]);

  /* ── «Цели навсегда»: секция верхнего уровня (§1.2) ─────────────────── */
  const foreverSection = useMemo(
    () => ({
      items: [...foreverFacts, ...contoursForever],
      earned: foreverFacts.length,
      total: foreverFacts.length + contoursForever.length,
    }),
    [foreverFacts, contoursForever],
  );

  /* Годовой фильтр: учебные годы, встречающиеся на полке, сверху вниз
   * (новейший первый). «Все годы» — вся полка. Действует на ряды-сезоны;
   * «Цели навсегда» вне сезонов — показывается всегда. */
  const yearOptions = useMemo(() => {
    const seen = new Map();
    for (const row of seasonRowsData.rows) {
      const ay = academicYearOfSeason(row.season);
      if (ay && !seen.has(ay.key)) seen.set(ay.key, ay);
    }
    return [...seen.values()].sort((a, b) => b.order - a.order);
  }, [seasonRowsData]);

  const currentRow = useMemo(() => {
    if (year !== "all" && academicYearOfSeason(currentSeason())?.key !== year)
      return null;
    return seasonRowsData.rows.find((r) => r.isCurrent) ?? null;
  }, [seasonRowsData, year]);

  const pastRows = useMemo(() => {
    const rows = seasonRowsData.rows.filter((r) => !r.isCurrent);
    if (year === "all") return rows;
    return rows.filter((row) => academicYearOfSeason(row.season)?.key === year);
  }, [seasonRowsData, year]);

  /* Сегмент «Все / Полученные / Цели» поверх годового фильтра. */
  const byFilter = (items) =>
    filter === "all"
      ? items
      : items.filter((i) => i.earned === (filter === "earned"));

  const visibleCurrent = useMemo(
    () => (currentRow ? byFilter(currentRow.thisSeasonItems) : []),
    [currentRow, filter],
  );

  const visiblePast = useMemo(
    () => pastRows.map((row) => ({ ...row, items: byFilter(row.items) })),
    [pastRows, filter],
  );

  const visibleForever = useMemo(
    () => byFilter(foreverSection.items),
    [foreverSection, filter],
  );

  /* §1.3: счёт шапки — ЧИСЛО фактов без знаменателя (каталог живой —
   * CRUD меняет его хоть завтра). Звания — на тропе, не путать с
   * «Освоено X из Y» лестницы уровней. */
  const shelfStats = useMemo(() => {
    const earned = new Set(earnedAchievementItems.map((i) => i.code)).size;
    const total = new Set(
      [...earnedAchievementItems, ...contourItems].map((i) => i.code),
    ).size;
    return { earned, total };
  }, [earnedAchievementItems, contourItems]);

  const nextSeasonTitle = useMemo(() => {
    const next = nextSeasonAfter(currentSeason());
    return next ? next.title : "";
  }, []);

  /* Пустые состояния по фильтру и году. */
  const emptyText = (() => {
    if (filter === "goals") {
      if (year !== "all") {
        const currentAy = academicYearOfSeason(currentSeason());
        if (currentAy?.key !== year) {
          return "В этом учебном году целей нет — цели живут в текущем сезоне";
        }
      }
      return nextSeasonTitle
        ? `Все цели закрыты — новые объявятся с началом ${nextSeasonTitle.toLowerCase()}`
        : "Все цели закрыты";
    }
    if (filter === "earned") {
      return "Пока ничего не получено — первый предмет появится после первого старта";
    }
    return "Здесь появятся предметы за спорт и активность клуба";
  })();

  const nothingVisible =
    visibleCurrent.length +
    visibleForever.length +
    visiblePast.reduce((n, r) => n + r.items.length, 0);

  const filterCounts = {
    all: shelfStats.total,
    earned: shelfStats.earned,
    goals: shelfStats.total - shelfStats.earned,
  };

  /* «Сибирский лев · коллекция собрана»: контуров не осталось нигде. */
  const collectionDone =
    contourItems.length === 0 && earnedAchievementItems.length > 0;

  /* Подпись годового фильтра: «Учебный год» — сокращаем до «Год» на узких. */
  const yearPickerHidden = yearOptions.length <= 1;

  return (
    <div className={styles.achievementsTab} ref={entranceRef}>
      {/* 0. МЕТРО-ТРОПА УРОВНЕЙ — «где я на всём пути» (не часть полки;
          единственный дом званий — §1.1) */}
      <LevelLadder />

      {/* Шапка полки: счёт числом + сортировка + годовой фильтр (без поиска) */}
      <div className={styles.header}>
        <div className={styles.headerText}>
          <h2 className={styles.title}>Полка трофеев</h2>
          <p className={styles.subtitle}>
            {showcaseLoading ? (
              "Загружаем полку…"
            ) : (
              <>
                Летопись сезонов и цели · получено{" "}
                <strong>{shelfStats.earned}</strong>{" "}
                {pluralizeNoun(shelfStats.earned, [
                  "трофей",
                  "трофея",
                  "трофеев",
                ])}{" "}
                · звания ступеней — на тропе выше
              </>
            )}
          </p>
        </div>
        {!showcaseLoading && (
          <div className={styles.controls}>
            <div
              className={styles.filters}
              role="group"
              aria-label="Фильтр коллекции"
            >
              {FILTERS.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  className={`${styles.filterBtn} ${
                    filter === key ? styles.filterBtnActive : ""
                  }`}
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                >
                  {label}
                  <span className={styles.filterCount}>
                    {filterCounts[key]}
                  </span>
                </button>
              ))}
            </div>
            {!yearPickerHidden && (
              <label className={styles.yearPicker} aria-label="Учебный год">
                <span className={styles.yearPickerLabel}>Учебный год</span>
                <span className={styles.yearPickerSelect}>
                  <select
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className={styles.yearSelect}
                  >
                    <option value="all">Все годы</option>
                    {yearOptions.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={13}
                    className={styles.yearChevron}
                    aria-hidden="true"
                  />
                </span>
              </label>
            )}
          </div>
        )}
      </div>

      {showcaseLoading ? (
        <ShelfSkeleton />
      ) : nothingVisible === 0 ? (
        <p className={styles.empty}>{emptyText}</p>
      ) : (
        <>
          {/* Текущий сезон: ТОЛЬКО сезонные (§1.2) — факты + контуры,
              «сгорят с концом сезона» */}
          {currentRow && visibleCurrent.length > 0 && (
            <section
              className={styles.season}
              aria-label={`${currentRow.season.title}: сезонные трофеи`}
            >
              <div className={styles.seasonHead}>
                <h3 className={styles.seasonTitle}>
                  {currentRow.season.title}
                  <span className={styles.seasonNow}>текущий</span>
                </h3>
                <span className={styles.seasonPeriod}>
                  {currentRow.season.period}
                </span>
                {currentRow.summary && (
                  <span className={styles.seasonSummary}>
                    {currentRow.summary}
                  </span>
                )}
              </div>
              <SubShelf
                label="Этот сезон"
                hint="сгорят с концом сезона"
                items={visibleCurrent}
                onOpen={setSelected}
              />
            </section>
          )}

          {/* «Цели навсегда»: секция ВЕРХНЕГО УРОВНЯ (§1.2) — свой счётчик,
              явный разделитель «вне сезонов» */}
          {visibleForever.length > 0 && (
            <section
              className={`${styles.season} ${styles.forever}`}
              aria-label="Цели навсегда: трофеи"
            >
              <div className={styles.seasonHead}>
                <h3 className={styles.seasonTitle}>Цели навсегда</h3>
                <span className={styles.seasonSummary}>
                  {foreverSection.earned} из {foreverSection.total}
                </span>
                <span className={styles.seasonPeriod}>
                  вне сезонов · не сгорают
                </span>
              </div>
              <div className={styles.plankRow}>
                {visibleForever.map((item) => (
                  <TrophySlot
                    key={item.key}
                    item={item}
                    onOpen={() => setSelected(item)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* «Сибирский лев · коллекция собрана» — почётная плашка, когда
              контуров не осталось нигде */}
          {collectionDone && filter !== "goals" && (
            <div className={styles.collectionDone}>
              <span className={styles.collectionDoneFigure}>
                <TrophyForm form="cup" color="#003466" earned />
              </span>
              <span>
                <span className={styles.collectionDoneTitle}>
                  Сибирский лев · коллекция собрана
                </span>
                <span className={styles.collectionDoneText}>
                  Полка полна — новые предметы объявятся с новыми сезонами
                </span>
              </span>
            </div>
          )}

          {/* Прошлые сезоны: летопись — только полученные предметы */}
          {visiblePast.map((row) =>
            row.items.length === 0 ? null : (
              <section
                key={row.season.key}
                className={`${styles.season} ${styles.seasonPast}`}
                aria-label={`${row.season.title}: трофеи`}
              >
                <div className={styles.seasonHead}>
                  <h3 className={styles.seasonTitle}>{row.season.title}</h3>
                  <span className={styles.seasonPeriod}>
                    {row.season.period}
                  </span>
                  {row.summary && (
                    <span className={styles.seasonSummary}>{row.summary}</span>
                  )}
                </div>
                <div className={styles.plankRow}>
                  {row.items.map((item) => (
                    <TrophySlot
                      key={item.key}
                      item={item}
                      onOpen={() => setSelected(item)}
                    />
                  ))}
                </div>
              </section>
            ),
          )}
        </>
      )}

      {/* Следующий сезон — бледная строка, без контуров «на всякий случай» */}
      {nextSeasonTitle && !showcaseLoading && (
        <div className={styles.seasonTeaser}>
          {nextSeasonTitle} · цели объявятся с началом сезона
        </div>
      )}

      {/* Мост к правилам */}
      <div className={styles.bridge}>
        <Link to="/levels" className={styles.bridgeLink}>
          Как начисляются баллы и что даёт каждый уровень
          <ArrowUpRight size={13} />
        </Link>
      </div>

      {selected && (
        <TrophyDrawer item={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
};

export default AchievementsTab;
