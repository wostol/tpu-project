/*
 * LION_FINISHES v10 — «параметрическая система света».
 *
 * КОРНЕВОЙ ДЕФЕКТ v9 №1: серебро и платина не различимы (обе «белые
 * стали»). v10 разводит ступени НЕ ручными артами, а ОДНОЙ формулой
 * света из Level.color (B-023): у каждой отделки — дескриптор
 * (обесцвечивание, температура, яркость, сила блика, ЗНАК ФОРМЫ),
 * и все шесть собираются одной функцией. Правка цвета ступени в CRUD
 * перекрашивает медальоны, кольцо и полку синхронно.
 *
 * ОСЬ СВЕТОВОЙ ИЕРАРХИИ (снизу вверх, «определи ступень взглядом»):
 *   Сталь …… steel    матовый тусклый холодный металл (≠ контур!)
 *   Бронза … bronze    тёплый низкий блеск
 *   Серебро … silver   ЯРКИЙ нейтрально-холодный полированный металл
 *   Золото … gold      тёплый янтарный блеск
 *   Платина … platinum САМЫЙ яркий холодный ЛЕДЯНОЙ металл
 *                       + ЗНАК ФОРМЫ: двойная оправа (внутреннее кольцо)
 *   Сибирский siberian ПИК ЯРКОСТИ: лучистая слоновая кость, сильнейший
 *                       блик, корона + золотая кайма + свечение (свой
 *                       класс света — не «платина + корона»)
 *
 * РАЗДЕЛЕНИЕ СЕРЕБРО/ПЛАТИНА (критично для ЛК и полки на 32px):
 *   яркость  — платина заметно ярче серебра (lift 0.55 против 0.40);
 *   температура — серебро нейтрально-холодное, платина ледяная
 *               (temp −0.85 против −0.30: синева платины читается);
 *   знак формы — у платины ВНУТРЕННЕЕ КОЛЬЦО на диске (двойная
 *               оправа), у серебра обычная кромка (см. LionSeal).
 *
 * ОДИН SPECULAR: в каждом градиенте ровно ОДНА полоса блика
 * (44% база → 52% пик → 58% база) — никаких «трёх полос».
 *
 * GHOST — ЕДИНСТВЕННЫЙ СПОСОБ «цель/будущее» (не два): тот же предмет
 * в muted-стали на ~55 % (медальоны тропы, слоты полки — одинаково).
 *
 * Отделка — чисто презентационный слой: в БД не попадает, миграций
 * не требует. Факт «получен/нет» остаётся правдой AwardedPrize /
 * LevelHistory (B-019): ghost просто не имеет строки там.
 */

/* ── утилиты цвета (hex → rgb → производные) ────────────────────────── */

const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(v)));

export const hexToRgb = (hex) => {
  const s = String(hex || "")
    .replace("#", "")
    .trim();
  const full =
    s.length === 3
      ? s
          .split("")
          .map((c) => c + c)
          .join("")
      : s;
  const n = parseInt(full || "003466", 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
};

const rgbStr = ({ r, g, b }) =>
  `rgb(${clamp255(r)} ${clamp255(g)} ${clamp255(b)})`;

const darken = (c, k) => ({
  r: c.r * (1 - k),
  g: c.g * (1 - k),
  b: c.b * (1 - k),
});

const lighten = (c, k) => ({
  r: c.r + (255 - c.r) * k,
  g: c.g + (255 - c.g) * k,
  b: c.b + (255 - c.b) * k,
});

const mixRgb = (a, b, f) => ({
  r: a.r + (b.r - a.r) * f,
  g: a.g + (b.g - a.g) * f,
  b: a.b + (b.b - a.b) * f,
});

/* обесцвечивание к нейтральному серому той же яркости */
const desaturate = (c, k) => {
  const l = 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;
  return mixRgb(c, { r: l, g: l, b: l }, k);
};

/* якоря температуры: холодный лёд и тёплое шампань */
const ICE = { r: 168, g: 206, b: 235 };
const WARM = { r: 255, g: 224, b: 168 };

/* ── диск-константа: фирменный синий градиент (без изменений) ────────── */

export const LION_DISC = {
  /* стопы радиального градиента (свет сверху-слева): яркая фирменная
     сталь → глубокий navy — как родной фон оригинальной эмблемы клуба */
  stops: [
    ["0%", "#1E63B4"],
    ["55%", "#0D3465"],
    ["100%", "#07233D"],
  ],
  rim: "rgba(214, 226, 238, 0.30)", // световой ободок
  /* золото «королевской» каймы Сибирского */
  goldRim: "#D4A017",
  /* ghost-диск — приглушённее, но читается на тёмном низе тропы */
  ghostStops: [
    ["0%", "#163052"],
    ["55%", "#0D2548"],
    ["100%", "#091830"],
  ],
};

/* muted-сталь для ghost: тот же предмет «выключен», не перекрашен */
export const GHOST_STEEL = {
  stops: [
    ["0%", "#67707D"],
    ["48%", "#99A2AF"],
    ["100%", "#76808D"],
  ],
  opacity: 0.62,
};

/* ── дескрипторы отделок (вся сборка — из этих чисел) ──────────────────
 * desat — обесцвечивание к нейтральному серому яркости;
 * temp  — температура: + к WARM-якорю (шампань), − к ICE-якорю;
 * lift  — подъём яркости (в белизну) — ось «дорогой металл светлее»;
 * spec  — сила ЕДИНОГО блика (0 — матовый, ~0.9 — зеркальный пик);
 * sign  — знак формы на медальоне (см. LionSeal):
 *           none    — обычная кромка;
 *           bezel   — ВНУТРЕННЕЕ КОЛЬЦО (двойная оправа) — платина;
 *           crown   — корона + золотая кайма + свечение — сибирский.
 */
const FINISH_PARAMS = {
  steel: { desat: 0.88, temp: -0.2, lift: 0.18, spec: 0.3, sign: "none" },
  bronze: { desat: 0.06, temp: 0.34, lift: 0.1, spec: 0.34, sign: "none" },
  silver: { desat: 0.55, temp: -0.3, lift: 0.4, spec: 0.58, sign: "none" },
  gold: { desat: 0.04, temp: 0.48, lift: 0.3, spec: 0.52, sign: "none" },
  platinum: { desat: 0.32, temp: -0.85, lift: 0.55, spec: 0.64, sign: "bezel" },
  siberian: { desat: 0.5, temp: 0.8, lift: 0.74, spec: 0.92, sign: "crown" },
};

/* ── порядок отделок ─────────────────────────────────────────────────── */

export const LION_FINISHES = [
  "steel",
  "bronze",
  "silver",
  "gold",
  "platinum",
  "siberian",
];

/* легаси-алиас: «engrave» → «steel» (контурная гравировка упразднена) */
export const finishAlias = { engrave: "steel" };

const normFinish = (finish) => {
  const f = finishAlias[finish] || finish;
  return FINISH_PARAMS[f] ? f : "steel";
};

/* Отделка ступени index из total (0-based, по порогу). Единственная
   ступень в справочнике = взрослый металл (gold), не сталь. */
export const finishForIndex = (index, total) => {
  const n = LION_FINISHES.length;
  const t = Math.max(1, Number(total) || 1);
  if (t <= 1) return "gold";
  const i = Math.min(t - 1, Math.max(0, Number(index) || 0));
  const ratio = i / (t - 1);
  return LION_FINISHES[
    Math.min(n - 1, Math.max(0, Math.round(ratio * (n - 1))))
  ];
};

/* Отделка по коду уровня (registration/bronze/…), фолбэк — по индексу. */
export const finishForLevel = (level, allLevels) => {
  const code = level?.code;
  if (code && LION_FINISHES.includes(code)) return code;
  const levels = (Array.isArray(allLevels) ? allLevels : [])
    .filter((l) => Number.isFinite(Number(l?.minPoints)))
    .sort((a, b) => Number(a.minPoints) - Number(b.minPoints));
  const idx = level ? levels.findIndex((l) => l.id === level.id) : -1;
  return finishForIndex(idx >= 0 ? idx : 0, levels.length);
};

/* ── ЕДИНСТВЕННАЯ формула света: Level.color → стопы градиента ───────── */

/*
 * Параметрическая сборка из Level.color (B-023) — «один свет, шесть
 * отделок». Тот же путь: обесцветить → сдвинуть температуру → поднять
 * яркость → ОДИН блик. Возвращает [[offset, color], …] для
 * <linearGradient> (135°, свет сверху-слева — задаёт LionSeal).
 */
export const finishStops = (finish, color) => {
  const p = FINISH_PARAMS[normFinish(finish)];
  const c = hexToRgb(color || "#003466");

  /* 1. обесцвечивание (сталь почти серая; золото сохраняет тон) */
  let m = desaturate(c, p.desat);
  /* 2. температура: тепло шампаня / холод льда */
  m = p.temp >= 0 ? mixRgb(m, WARM, p.temp) : mixRgb(m, ICE, -p.temp);
  /* 3. яркость — ось «ступень дороже → металл светлее» */
  m = lighten(m, p.lift);

  /* 4. ОДИН specular (44→52→58): ровно одна полоса блика на градиент */
  return [
    ["0%", rgbStr(darken(m, 0.26))],
    ["44%", rgbStr(m)],
    ["52%", rgbStr(lighten(m, p.spec))],
    ["58%", rgbStr(m)],
    ["100%", rgbStr(darken(m, 0.3))],
  ];
};

/* Знак формы отделки: none / bezel (платина) / crown (сибирский). */
export const finishSign = (finish) => FINISH_PARAMS[normFinish(finish)].sign;

/* Мини-рампа металла для ЛЮБОГО цвета (полка трофеев): тот же свет,
 * что и у печатей — лев на кубке/медали не «плоская заливка каталога»,
 * а металл с бликом. Синхронно с кольцом и палитрой по построению. */
export const lionRamp = (color) => {
  const c = hexToRgb(color || "#003466");
  const m = lighten(c, 0.3);
  return [
    ["0%", rgbStr(darken(c, 0.18))],
    ["44%", rgbStr(m)],
    ["52%", rgbStr(lighten(m, 0.5))],
    ["58%", rgbStr(m)],
    ["100%", rgbStr(darken(c, 0.22))],
  ];
};

/* (легаси) сталь контурной гравировки v6-v9 — больше не используется:
 * первая ступень «Регистрация» теперь ПОЛНОЦЕННЫЙ стальной металл. */
export const ENGRAVE_STEEL = "#D3DEE9";
