/*
 * lionGeometry — параметрическая геометрия семьи печатей льва.
 *
 * ОДИН ракурс на всю прогрессию (анфас), меняются только три вещи:
 * размер гривы, поза (сидит → стоит → рычит → стойкий → гербовый)
 * и цвет = Level.color (B-023). Шесть возрастов читаются как один
 * лев, взрослеющий с балансом, а не как шесть иллюстраций.
 *
 * Геометрия — чистые данные (path + параметры), без React: этот
 * модуль используется и <LionSeal /> (печать), и мокапом дизайн-
 * проверки. Единицы — viewBox 120×120, земля y≈103, все возрасты
 * стоят на одной линии — семья читается в ряд.
 *
 * ДВЕ ТОНА на цвет ступени (как на гербовой монете):
 *   deep  = Level.color — грива, хвост-кисть, «шерсть по краю»;
 *   light = Level.color + 42 % белого — морда, грудь, лапы.
 * Детали (глаза/нос/пасть) — всегда тёмная тушь на светлой морде.
 * Колодец тоже адаптивен: под очень тёмным львом (сибирский navy)
 * светлеет, чтобы силуэт не растворялся на диске.
 *
 * Возрасты (ключи = LION_STAGE_STATES из lionStages.js):
 *   outline — львёнок: сидит, БЕЗ гривы, уши на макушке, хвост колечком;
 *   flat    — подросток: короткая грива-ободок, узкая грудь;
 *   duotone — молодой: средняя грива, грудь шире, появляются усы;
 *   full    — взрослый: полная грива, РЫЧИТ (открытая пасть), широкая стойка;
 *   ice     — платиновый: полная грива + корона, стойкий, прямая пасть;
 *   crown   — сибирский: полная грива + большая корона + звезда на
 *             груди, гербовая симметрия.
 */

const TAU = Math.PI * 2;
const f = (n) => +n.toFixed(2);

const TAILS = {
  /* хвост — лента в тоне гривы + кисточка ЦЕНТРОМ на конце хвоста */
  curl: { d: "M77 84.5 C86 82.5 90.5 76 89.6 68.5", tuft: [89.6, 67.4, 3.2] },
  teen: { d: "M75.5 85 C85 83 88.5 75.5 86.5 68.5", tuft: [85.9, 66.4, 3] },
  young: { d: "M75.5 85 C85 83 88.5 75.5 86.5 68.5", tuft: [85.9, 66.4, 3] },
  wide: { d: "M76.5 84 C86.5 82 90 74 88 66.5", tuft: [87.4, 64.4, 3] },
  firm: { d: "M76 85 C85.5 83 89 75.5 87 68.5", tuft: [86.4, 66.4, 3] },
  heraldic: { d: "M77 85 C86.5 83 90 75 88 67.5", tuft: [87.4, 65.4, 3.2] },
};

const circleD = (cx, cy, r) =>
  `M${f(cx - r)} ${f(cy)} a${f(r)} ${f(r)} 0 1 0 ${f(r * 2)} 0 a${f(r)} ${f(r)} 0 1 0 ${f(-r * 2)} 0 Z`;

/* Хохолок на макушке львёнка — маркер «это детёныш льва». */
const CUB_TUFT = "M57.4 35.4 L60 28.2 L62.6 35.4 Z";

/* ── цвет ─────────────────────────────────────────────────────────── */

const hexToRgb = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
  if (!m) return [128, 128, 128];
  const v = m[1];
  return [
    parseInt(v.slice(0, 2), 16),
    parseInt(v.slice(2, 4), 16),
    parseInt(v.slice(4, 6), 16),
  ];
};

const rgbToHex = (r, g, b) =>
  "#" +
  [r, g, b]
    .map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, "0"))
    .join("");

/* Смешение двух hex: t=0 → a, t=1 → b. */
export const mixHex = (a, b, t) => {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  return rgbToHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
};

/* Относительная светлота hex (0…1, приближение sRGB). */
export const luminanceOf = (hex) => {
  const [r, g, b] = hexToRgb(hex);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

/* Насыщенность (0…1) — мера «серости» цвета. */
const saturationOf = (hex) => {
  const [r, g, b] = hexToRgb(hex);
  return (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
};

/* Два тона печати для цвета ступени.
   Логика герба-монеты: грива/шерсть — глубокий тон, морда/грудь — светлый.
   Для «серебристых» малонасыщенных цветов (серебро/платина) контраст
   морда↔грива сам по себе слаб — грива программно притемняется
   (смешение с тушью), чтобы семья читалась одним правилом на любом
   Level.color — палитра по-прежнему приходит только из справочника. */
export const lionTones = (hex) => ({
  deep: saturationOf(hex) < 0.3 ? mixHex(hex, "#12233b", 0.26) : hex,
  light: mixHex(hex, "#ffffff", 0.42),
  ink: "#12233b",
});

/* Колодец: тёмный navy по умолчанию; под очень тёмным львом (сибирский
 * #003466) светлеет — иначе лев растворяется на диске. */
export const lionWellTone = (hex) =>
  luminanceOf(hex) < 0.22
    ? { bg: "#e9eef5", line: "rgba(11,31,51,0.22)", shadow: "rgba(11,31,51,0.2)" }
    : { bg: "#1a2140", line: null, shadow: "rgba(11,31,51,0.22)" };

/* ── параметры возрастов ──────────────────────────────────────────── */

const AGES = {
  outline: {
    head: { cy: 48, r: 14 },
    mane: null,
    ears: { cy: 36.4, r: 4.2, dx: 10.2 },
    tuft: true, /* хохолок на макушке — «это львёнок», не медвежонок */
    pose: "sit",
    mouth: "smile",
    eyes: { r: 2.4, cy: 45, dx: 5.2 },
    nose: "cub",
    tail: "curl",
  },
  flat: {
    head: { cy: 45, r: 12.5 },
    mane: { n: 10, base: 18.5, tip: 22.5 },
    pose: "teen",
    mouth: "smile",
    eyes: { r: 1.9, cy: 42, dx: 4.8 },
    nose: "small",
  },
  duotone: {
    head: { cy: 44, r: 13 },
    mane: { n: 14, base: 21, tip: 28.5 },
    pose: "young",
    mouth: "smile",
    eyes: { r: 1.9, cy: 42, dx: 4.8 },
    nose: "std",
    whiskers: true,
  },
  full: {
    head: { cy: 44, r: 13.5 },
    mane: { n: 16, base: 23.5, tip: 33 },
    pose: "wide",
    mouth: "roar",
    eyes: { r: 2, cy: 43, dx: 5 },
    nose: "std",
    brows: "angled",
    whiskers: true,
  },
  ice: {
    head: { cy: 44, r: 13.5 },
    mane: { n: 16, base: 23.5, tip: 33 },
    pose: "firm",
    mouth: "firm",
    eyes: { r: 2, cy: 43.2, dx: 5 },
    nose: "std",
    brows: "straight",
    whiskers: true,
    crown: "firm",
  },
  crown: {
    head: { cy: 44, r: 13.5 },
    mane: { n: 16, base: 23.5, tip: 33.5 },
    pose: "heraldic",
    mouth: "heraldic",
    eyes: { r: 2, cy: 43, dx: 5 },
    nose: "std",
    whiskers: true,
    crown: "grand",
    star: true,
  },
};

export const LION_STATE_KEYS = Object.keys(AGES);

/* ── генераторы path ───────────────────────────────────────────────── */

/* Грива: живой солнечный венец — лучи разной длины (чередование),
 * ниже горизонта чуть гуще (львиная грива пышнее снизу). */
const manePath = ({ n, base, tip }, cx = 60, cy = 44) => {
  const step = TAU / n;
  let d = "";
  for (let i = 0; i < n; i++) {
    const aTip = -Math.PI / 2 + i * step;
    const aVal = aTip + step / 2;
    const long = i % 2 === 0;
    const down = Math.sin(aTip) > 0.45 ? 1.08 : 1;
    const rTip = tip * (long ? 1 : 0.86) * down;
    const tx = f(cx + Math.cos(aTip) * rTip);
    const ty = f(cy + Math.sin(aTip) * rTip);
    const vx = f(cx + Math.cos(aVal) * base);
    const vy = f(cy + Math.sin(aVal) * base);
    d += (i === 0 ? `M ${tx} ${ty}` : ` L ${tx} ${ty}`) + ` L ${vx} ${vy}`;
  }
  return `${d} Z`;
};

/* Тела/позы: грудь + лапы (анфас, симметрично, земля y≈103). */
const BODIES = {
  sit: {
    /* львёнок сидит: стройная груша + БОЛЬШИЕ лапки у груди */
    chest: "M60 61 C48.5 61 43 70 44.5 80 C46 91.5 51.5 98 60 98 C68.5 98 74 91.5 75.5 80 C77 70 71.5 61 60 61 Z",
    legs: ["M51.6 82.5 h8.2 a4.1 4.1 0 0 1 4.1 4.1 v12 a4.1 4.1 0 0 1 -4.1 4.1 h-8.2 a4.1 4.1 0 0 1 -4.1 -4.1 v-12 a4.1 4.1 0 0 1 4.1 -4.1 Z",
           "M60.2 82.5 h8.2 a4.1 4.1 0 0 1 4.1 4.1 v12 a4.1 4.1 0 0 1 -4.1 4.1 h-8.2 a4.1 4.1 0 0 1 -4.1 -4.1 v-12 a4.1 4.1 0 0 1 4.1 -4.1 Z"],
    toes: [[55.7, 96], [64.3, 96]],
  },
  teen: {
    chest: "M49 66.5 Q60 62 71 66.5 L74 89 Q60 96 46 89 Z",
    legs: ["M52.8 86.5 h7 a3.5 3.5 0 0 1 3.5 3.5 v9.5 a3.5 3.5 0 0 1 -3.5 3.5 h-7 a3.5 3.5 0 0 1 -3.5 -3.5 v-9.5 a3.5 3.5 0 0 1 3.5 -3.5 Z",
           "M60.2 86.5 h7 a3.5 3.5 0 0 1 3.5 3.5 v9.5 a3.5 3.5 0 0 1 -3.5 3.5 h-7 a3.5 3.5 0 0 1 -3.5 -3.5 v-9.5 a3.5 3.5 0 0 1 3.5 -3.5 Z"],
    toes: [[56.3, 99.5], [63.7, 99.5]],
    tail: "M75.5 85 C85 83 88.5 75.5 86.5 68.5",
  },
  young: {
    chest: "M46.5 68 Q60 62.5 73.5 68 L78 92 Q60 100 42 92 Z",
    legs: ["M50.9 88.5 h7.4 a3.7 3.7 0 0 1 3.7 3.7 v7.4 a3.7 3.7 0 0 1 -3.7 3.7 h-7.4 a3.7 3.7 0 0 1 -3.7 -3.7 v-7.4 a3.7 3.7 0 0 1 3.7 -3.7 Z",
           "M61.7 88.5 h7.4 a3.7 3.7 0 0 1 3.7 3.7 v7.4 a3.7 3.7 0 0 1 -3.7 3.7 h-7.4 a3.7 3.7 0 0 1 -3.7 -3.7 v-7.4 a3.7 3.7 0 0 1 3.7 -3.7 Z"],
    toes: [[54.6, 100], [65.4, 100]],
    tail: "M75.5 85 C85 83 88.5 75.5 86.5 68.5",
  },
  wide: {
    chest: "M43 66 Q60 59.5 77 66 L82 93 Q60 103.5 38 93 Z",
    legs: ["M47.6 88.5 h7.6 a3.8 3.8 0 0 1 3.8 3.8 v6.9 a3.8 3.8 0 0 1 -3.8 3.8 h-7.6 a3.8 3.8 0 0 1 -3.8 -3.8 v-6.9 a3.8 3.8 0 0 1 3.8 -3.8 Z",
           "M64.8 88.5 h7.6 a3.8 3.8 0 0 1 3.8 3.8 v6.9 a3.8 3.8 0 0 1 -3.8 3.8 h-7.6 a3.8 3.8 0 0 1 -3.8 -3.8 v-6.9 a3.8 3.8 0 0 1 3.8 -3.8 Z"],
    toes: [[51.4, 100], [68.6, 100]],
    tail: "M76.5 84 C86.5 82 90 74 88 66.5",
  },
  firm: {
    chest: "M45 66 Q60 61 75 66 L79 92 Q60 101.5 41 92 Z",
    legs: ["M51.8 88 h6.8 a3.4 3.4 0 0 1 3.4 3.4 v7.9 a3.4 3.4 0 0 1 -3.4 3.4 h-6.8 a3.4 3.4 0 0 1 -3.4 -3.4 v-7.9 a3.4 3.4 0 0 1 3.4 -3.4 Z",
           "M61.4 88 h6.8 a3.4 3.4 0 0 1 3.4 3.4 v7.9 a3.4 3.4 0 0 1 -3.4 3.4 h-6.8 a3.4 3.4 0 0 1 -3.4 -3.4 v-7.9 a3.4 3.4 0 0 1 3.4 -3.4 Z"],
    toes: [[55.2, 100], [64.8, 100]],
    tail: "M76 85 C85.5 83 89 75.5 87 68.5",
  },
  heraldic: {
    chest: "M44 66 Q60 60.5 76 66 L80 92.5 Q60 101.5 40 92.5 Z",
    legs: ["M51 88 h7 a3.5 3.5 0 0 1 3.5 3.5 v7.9 a3.5 3.5 0 0 1 -3.5 3.5 h-7 a3.5 3.5 0 0 1 -3.5 -3.5 v-7.9 a3.5 3.5 0 0 1 3.5 -3.5 Z",
           "M62 88 h7 a3.5 3.5 0 0 1 3.5 3.5 v7.9 a3.5 3.5 0 0 1 -3.5 3.5 h-7 a3.5 3.5 0 0 1 -3.5 -3.5 v-7.9 a3.5 3.5 0 0 1 3.5 -3.5 Z"],
    toes: [[54.5, 100], [65.5, 100]],
    tail: "M77 85 C86.5 83 90 75 88 67.5",
  },
};

/* Морда: нос + филтрум + пасть, усы по возрасту. */
const FACE = {
  noseCub: "M56.2 49.6 H63.8 L60 52.6 Z",
  noseSmall: "M56.8 49.4 H63.2 L60 52.6 Z",
  nose: "M55.8 48.4 H64.2 L60 52.6 Z",
  philtrum: "M60 52.6 V54.6",
  smile: "M54.4 58 Q57.2 60.4 60 58.2 Q62.8 60.4 65.6 58",
  roar: "M54 51.6 Q60 49.6 66 51.6 L64.8 59.4 Q60 63 55.2 59.4 Z",
  firm: "M55.4 57.8 H64.6",
  heraldic: "M55.6 57.6 H64.4",
  whiskerL: "M47.6 48.2 Q50.2 46.6 52.6 47.6",
  whiskerR: "M72.4 48.2 Q69.8 46.6 67.4 47.6",
};

/* Короны (акцент — золото венца, не Level.color); крупный размер —
   читаются уже на 58 px узлах тропы. */
const CROWNS = {
  firm: "M50.8 32.4 C55.2 36.4 64.8 36.4 69.2 32.4 L67.2 17.6 L61.6 24.4 L60 13.6 L58.4 24.4 L52.8 17.6 Z",
  grand: "M49.2 31 L53.8 14.4 L58 21.2 L60 10.4 L62 21.2 L66.2 14.4 L70.8 31 Q60 35.6 49.2 31 Z",
};

/* Самоцвет в большой короне (сибирский). */
const CROWN_GEM = "M60 26 m-2 0 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0 Z";

/* Звезда на груди (сибирский). */
const STAR =
  "M60 71.4 L62.3 78.2 L69.6 78.5 L63.8 83.4 L65.8 90.6 L60 86.4 L54.2 90.6 L56.2 83.4 L50.4 78.5 L57.7 78.2 Z";

/* ── сборка ─────────────────────────────────────────────────────────── */

/*
 * buildLion(state, color, { outline }) — полная геометрия печати.
 * Элементы с тегом тона:
 *   deepFills  — грива/кисть хвоста (Level.color);
 *   lightFills — морда, уши, тело, лапы (светлый тон);
 *   strokes    — штрихи деталей тушью (морда, усы, брови, хвост);
 *   dots       — глаза;
 *   golds      — корона/звезда (золото, в контуре красятся цветом).
 */
export const buildLion = (state, color, { outline = false } = {}) => {
  const a = AGES[state] || AGES.full;
  const tones = lionTones(color);
  const cx = 60;

  /* грива — тёмный тон; уши/голова/тело — светлый */
  const deepFills = [];
  const lightFills = [];

  if (a.mane) deepFills.push(manePath(a.mane, cx, a.head.cy));
  if (a.ears) {
    const e = a.ears;
    lightFills.push(
      `M${f(cx - e.dx - e.r)} ${e.cy} a${e.r} ${e.r} 0 1 0 ${f(e.r * 2)} 0 a${e.r} ${e.r} 0 1 0 ${f(-e.r * 2)} 0 Z`,
      `M${f(cx + e.dx - e.r)} ${e.cy} a${e.r} ${e.r} 0 1 0 ${f(e.r * 2)} 0 a${e.r} ${e.r} 0 1 0 ${f(-e.r * 2)} 0 Z`,
    );
  }
  const r = a.head.r;
  lightFills.push(`M${f(cx - r)} ${a.head.cy} a${r} ${r} 0 1 0 ${f(r * 2)} 0 a${r} ${r} 0 1 0 ${f(-r * 2)} 0 Z`);

  const body = BODIES[a.pose] || BODIES.stand;
  lightFills.push(body.chest, ...(body.legs || []));

  /* хвост — лента в тоне гривы + кисточка ЦЕНТРОМ на конце (не «точка
     в воздухе»): одна таблица TAILS, кисточка в deepFills. */
  const tailKey = a.tail === "curl" ? "curl" : a.pose;
  const tail = TAILS[tailKey];
  const deepStrokes = [];
  if (tail) {
    deepStrokes.push({ d: tail.d, w: 3.6 });
    deepFills.push(circleD(tail.tuft[0], tail.tuft[1], tail.tuft[2]));
  }

  /* хохолок на макушке львёнка */
  if (a.tuft) deepFills.push(CUB_TUFT);

  /* детали морды (тушь) */
  const strokes = [];
  const noseKey = a.nose === "cub" ? "noseCub" : a.nose === "small" ? "noseSmall" : "nose";
  if (a.mouth === "roar") {
    strokes.push({ d: FACE.roar, fill: true });
    strokes.push({ d: FACE[noseKey], fill: true });
  } else {
    strokes.push({ d: FACE[noseKey], fill: true });
    strokes.push({ d: FACE.philtrum, w: 2.4 });
    strokes.push({ d: FACE[a.mouth] || FACE.smile, w: 2.6 });
  }
  if (a.whiskers) {
    strokes.push({ d: FACE.whiskerL, w: 2.2 });
    strokes.push({ d: FACE.whiskerR, w: 2.2 });
  }
  if (a.brows === "angled") {
    strokes.push({ d: "M52.2 38.6 L58 40.2", w: 2.4 });
    strokes.push({ d: "M62 40.2 L67.8 38.6", w: 2.4 });
  } else if (a.brows === "straight") {
    strokes.push({ d: "M52.4 39 h5.2", w: 2.4 });
    strokes.push({ d: "M62.4 39 h5.2", w: 2.4 });
  }
  /* пальцы лап — короткие насечки туши */
  (body.toes || []).forEach(([tx, ty]) => {
    strokes.push({ d: `M${tx - 2.2} ${ty - 5.2} V${ty - 1.4}`, w: 1.6 });
    strokes.push({ d: `M${tx + 2.2} ${ty - 5.2} V${ty - 1.4}`, w: 1.6 });
  });

  /* глаза */
  const dots = [
    { cx: cx - a.eyes.dx, cy: a.eyes.cy, r: a.eyes.r },
    { cx: cx + a.eyes.dx, cy: a.eyes.cy, r: a.eyes.r },
  ];

  /* золотые акценты */
  const golds = [];
  if (a.crown) golds.push(CROWNS[a.crown]);
  if (a.crown === "grand") golds.push(CROWN_GEM);
  if (a.star) golds.push(STAR);

  return { state, color, tones, outline, deepFills, lightFills, deepStrokes, strokes, dots, golds };
};

