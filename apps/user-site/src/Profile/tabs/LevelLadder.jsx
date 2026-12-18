import React, { useEffect, useMemo, useRef, useState, useId } from "react";
import { Link } from "react-router-dom";
import styles from "./LevelLadder.module.css";
import { useProfileData } from "../ProfileDataContext";
import { pluralizePoints } from "./pointsUtils";
import { finishForIndex } from "../lionFinishes";
import LionSeal from "../LionSeal";
import { Check, Lock, Gift } from "./icons";

/*
 * «ПУТЬ СИБИРСКОГО ЛЬВА» — тропа уровней (концепт v2, ревизия v6).
 *
 * ЧТО ИЗМЕНИЛОСЬ В v6 (по итогам ревью превью):
 *   - подписи ступеней ЧИСТЫЕ: чипы-призы у узлов убраны — призы живут
 *     на странице правил, куда ведут и «Призы ступеней», и карточка
 *     «Следующая награда» (якорь #prizes); у тропы остаётся только
 *     статус узла (цель/дата/«вы здесь»);
 *   - «Следующая награда» — иконка ПОДАРКА (не звезда) + переход на
 *     страницу правил по якорю;
 *   - медальоны: диск — ФИРМЕННЫЙ синий градиент (LION_DISC), львы —
 *     светлые металлы (см. LionSeal v6: маска исправлена, светотень —
 *     overlay), Сибирский — оригинальная эмблема с золотой каймой,
 *     без короны; ghost — приглушённое настоящее (~55/65 %);
 *   - флажок «вы здесь» — без белой обводки.
 *
 * НАСЛЕДИЕ v5: узлы по РЕАЛЬНЫМ дистанциям в баллах
 * (0→500→1200→2500→3500→5000), подписи чередуются сверху/снизу как
 * на метро-схеме, тропа позади — цвета пройденных ступеней, метки
 * «Старт»/«Вершина» задают направление. Фон тропы — сгенерированная
 * картина сибирского хребта (image/path/path-landscape.png).
 *
 * РЕЖИМЫ: >1100 px — тропа с рельефом (S-кривая); ≤1100 px —
 * серпантин в два ряда; ≤640 px — вертикальная тропа (узлы слева,
 * подписи справа).
 *
 * Уровень считается по lifetimePoints (накопленный итог, не баланс):
 * покупка мерча не понижает ступень.
 */

const fmt = (n) => Number(n || 0).toLocaleString("ru-RU");

/* «13 июл» — дата перехода на ступень (минуты избыточны). */
const formatStepDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d
    .toLocaleDateString("ru-RU", { day: "numeric", month: "short" })
    .replace(/\.$/, "");
};

/* Короткое название приза: «Сумка для обуви / Бутылка / Кепка» → «Сумка для обуви». */
const shortPrize = (prize) =>
  String(prize || "")
    .split("/")[0]
    .replace(/[,;]?\s*$/, "")
    .trim();

/* ── геометрия тропы ─────────────────────────────────────────────────── */

/* S-образный профиль высот: старт низкий, разгон в середине, выход
   наверх. smoothstep по ИНДЕКСУ узла — при любой длине справочника. */
const smoothstep = (f) => f * f * (3 - 2 * f);

const nodePoints = (levels, geo) => {
  const n = levels.length;
  const maxPts = Math.max(1, Number(levels[n - 1]?.minPoints) || 1);
  return levels.map((l, i) => {
    const f = Math.min(1, Math.max(0, (Number(l.minPoints) || 0) / maxPts));
    /* x — пропорционально РЕАЛЬНЫМ дистанциям в баллах */
    const x = geo.padX + f * (geo.width - 2 * geo.padX);
    /* y — S-подъём по индексу */
    const y =
      geo.yBottom -
      smoothstep(n <= 1 ? 1 : i / (n - 1)) * (geo.yBottom - geo.yTop);
    return { x, y, f };
  });
};

/* Catmull-Rom → кубические Безье: органичная тропа ЧЕРЕЗ узлы. */
const smoothPathThrough = (pts) => {
  if (!pts || pts.length < 2) return "";
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
};

/* Catmull-Rom → кубические Безье: органичная тропа ЧЕРЕЗ узлы. */

/* ── режим отображения ──────────────────────────────────────────────── */

/*
 * F46: брейкпоинты тропы — константы одного источника. CSS-файл
 * (LevelLadder.module.css) использует те же значения в media-запросах;
 * меняются только здесь парой.
 */
export const LADDER_BREAKPOINTS = { serp: 1100, rail: 640 };

const useLayoutMode = () => {
  const [mode, setMode] = useState("curve");
  useEffect(() => {
    const mqWide = window.matchMedia(
      `(max-width: ${LADDER_BREAKPOINTS.serp}px)`,
    );
    const mqRail = window.matchMedia(
      `(max-width: ${LADDER_BREAKPOINTS.rail}px)`,
    );
    const update = () =>
      setMode(mqRail.matches ? "rail" : mqWide.matches ? "serp" : "curve");
    update();
    mqWide.addEventListener("change", update);
    mqRail.addEventListener("change", update);
    return () => {
      mqWide.removeEventListener("change", update);
      mqRail.removeEventListener("change", update);
    };
  }, []);
  return mode;
};

/* Реальная px-ширина гео-бокса (тропа/серпантин): подписи считаются в
 * ПИКСЕЛЯХ контейнера, а не в юнитах viewBox. При узких окнах (900px)
 * сдвиги и ширины подписей больше не «съезжают» относительно мест —
 * масштаб k = фактическая ширина / viewBox. */
const useBoxWidth = (ref, mode) => {
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver((entries) => {
      const cr = entries[0].contentRect;
      if (cr.width > 0) setW(Math.round(cr.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, mode]);
  return w;
};

/* ── элементы узла ────────────────────────────────────────────────────── */

/*
 * Медальон узла: ОДИН лев в отделке ступени на navy-диске.
 * Пройденное/текущее — полная отделка; БУДУЩЕЕ — ghost: тот же
 * медальон в muted-стали на ~45 % + замок-бейдж (идентичность
 * сохраняется, статус читается дополнительно). Текущая ступень
 * отличается ОРЕОЛОМ (sealGlow) и меткой-флажком.
 */
const SealPlate = ({ level, finish, size, state }) => {
  const color = level?.color || "#003466";
  return (
    <div className={styles.seal} style={{ "--node-color": color }}>
      {state === "current" && (
        <span className={styles.sealGlow} aria-hidden="true" />
      )}
      <LionSeal
        className={styles.sealArt}
        finish={finish}
        color={color}
        size={size}
        ghost={state === "future"}
      />
      {state === "passed" && (
        <span className={styles.sealCheck}>
          <Check size={13} />
        </span>
      )}
      {state === "future" && (
        <span className={styles.sealLock}>
          <Lock size={12} />
        </span>
      )}
      {state === "current" && (
        <>
          {/* флажок-пин над печатью: метка узла */}
          <svg
            className={styles.sealFlag}
            viewBox="0 0 14 22"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M3 2 V20" strokeWidth="2" strokeLinecap="round" />
            <path d="M3 2 H12.5 L9 6 L12.5 10 H3 Z" strokeLinejoin="round" />
          </svg>
        </>
      )}
    </div>
  );
};

/* Техстрока под названием: цель / «вы здесь» / дата получения. */
const NodeMeta = ({ level, state, date, hereText }) => {
  if (state === "future") {
    return (
      <p className={styles.nodeGoal}>
        цель — {fmt(level?.minPoints)}{" "}
        {pluralizePoints(Number(level?.minPoints) || 0)}
      </p>
    );
  }
  if (state === "current") {
    return (
      <p className={styles.nodeHere}>
        <span className={styles.hereDot} aria-hidden="true" />
        {hereText}
      </p>
    );
  }
  if (date) {
    return (
      <p
        className={styles.nodeDate}
        title={new Date(date).toLocaleDateString("ru-RU")}
      >
        получено {formatStepDate(date)}
      </p>
    );
  }
  return null;
};

/* Чипы-призы убраны с узлов (v6): призы живут на странице правил —
   туда ведут «Призы ступеней» и карточка «Следующая награда». */

/* ── геометрия режимов ───────────────────────────────────────────────── */

/* Тропа (десктоп): viewBox 1000×560, узлы на кривой. Высоты выбраны
   так, чтобы «надтропные» подписи плотного кластера не упирались в
   верхнюю кромку карточки. */
/* yTop/padX с запасом под «надтропные» подписи плотного кластера
   и под кромки карточки (медальон у «Вершины» не обрезается). */
const TRAIL_GEO = {
  width: 1000,
  height: 560,
  padX: 88,
  yBottom: 442,
  yTop: 132,
};

/* Серпантин: два ряда по три, поворот справа; ряды сомкнуты — без
   мёртвого зазора по вертикали. */
const SERP_GEO = {
  width: 1000,
  height: 530,
  cols: [167, 500, 833],
  yBottom: 400,
  yTop: 170,
};

const LevelLadder = () => {
  const {
    allLevels,
    lifetimePoints,
    currentLevel,
    levelHistory,
    awardedPrizes,
  } = useProfileData();

  /* FIX (крэш «Cannot read properties of undefined (reading 'length')",
     LevelLadder.jsx:685): пока /profile/me не ответил (или поле не
     пришло), контекст отдаёт awardedPrizes === undefined — и прямой
     awardedPrizes.length в JSX ронял компонент. Нормализуем ОДИН раз
     и дальше работаем только со списком. */
  const awardedPrizesList = Array.isArray(awardedPrizes) ? awardedPrizes : [];

  const mode = useLayoutMode();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const trailGradId = `trail-grad-${uid}`;

  const sorted = useMemo(
    () =>
      [...(Array.isArray(allLevels) ? allLevels : [])]
        .filter((l) => Number.isFinite(Number(l?.minPoints)))
        .sort((a, b) => Number(a.minPoints) - Number(b.minPoints)),
    [allLevels],
  );

  const n = sorted.length;

  /* Дата перехода на ступень — из LevelHistory (B-019, /profile/me). */
  const dateByLevelId = useMemo(() => {
    const map = new Map();
    (Array.isArray(levelHistory) ? levelHistory : []).forEach((h) => {
      if (h?.toLevel !== undefined && h?.toLevel !== null) {
        map.set(Number(h.toLevel), h.createdAt);
      }
    });
    return map;
  }, [levelHistory]);

  /* Текущая ступень — по lifetimePoints (а не балансу). */
  const currentIdx = useMemo(() => {
    if (n === 0) return -1;
    const byId = currentLevel
      ? sorted.findIndex((l) => l.id === currentLevel.id)
      : -1;
    if (byId >= 0) return byId;
    let idx = 0;
    sorted.forEach((l, i) => {
      if (lifetimePoints >= Number(l.minPoints)) idx = i;
    });
    return idx;
  }, [sorted, currentLevel, lifetimePoints]);

  /* Спека, раздел 3: лента переходов «дата: А → Б» и призы за уровни —
   * только реальные факты (LevelHistory / AwardedPrize из /profile/me). */
  const levelNameById = useMemo(() => {
    const map = new Map();
    sorted.forEach((l) => map.set(Number(l.id), l.name));
    return map;
  }, [sorted]);

  const stepDate = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d
      .toLocaleDateString("ru-RU", { day: "numeric", month: "short" })
      .replace(/\.$/, "");
  };

  const levelTransitions = useMemo(
    () =>
      (Array.isArray(levelHistory) ? levelHistory : [])
        .filter((h) => h.toLevel !== undefined && h.toLevel !== null)
        .map((h) => ({
          id: h.id,
          dateText: stepDate(h.createdAt),
          fromName: h.fromLevel
            ? levelNameById.get(Number(h.fromLevel)) || null
            : null,
          toName: levelNameById.get(Number(h.toLevel)) || "новый уровень",
        })),
    [levelHistory, levelNameById],
  );

  const awardedPrizesFacts = useMemo(
    () =>
      awardedPrizesList.map((p) => ({
        id: p.id,
        prize: p.prize,
        levelName: levelNameById.get(Number(p.levelId)) || "уровень",
        dateText: stepDate(p.createdAt),
      })),
    [awardedPrizesList, levelNameById],
  );

  if (n === 0 || currentIdx < 0) return null;

  const nextLevel = sorted[currentIdx + 1] || null;
  const left = nextLevel
    ? Math.max(0, Number(nextLevel.minPoints) - lifetimePoints)
    : 0;
  const done = currentIdx; // ступени строго позади текущей
  const curColor = sorted[currentIdx]?.color || "#003466";
  const hasPrizes = sorted.some((l) => l?.prize);

  const nodeState = (i) =>
    i < currentIdx ? "passed" : i === currentIdx ? "current" : "future";

  /* ── координаты узлов ─────────────────────────────────────────────── */
  const trailPts = nodePoints(sorted, TRAIL_GEO);
  const serpPts = sorted.map((_, i) => {
    const col = SERP_GEO.cols[i % 3];
    const row = i < 3 ? 0 : 1; // 0..2 нижний ряд, 3..5 верхний
    return {
      x: row === 0 ? col : SERP_GEO.cols[2 - (i - 3)],
      y: row === 0 ? SERP_GEO.yBottom : SERP_GEO.yTop,
    };
  });

  /* Тропа позади — градиент цветов пройденных ступеней, впереди — пунктир. */
  const trailGrad = (
    <linearGradient id={trailGradId} x1="0" y1="0" x2="1" y2="0">
      {sorted.slice(0, currentIdx + 1).map((l, i, arr) => (
        <stop
          key={l.id ?? i}
          offset={`${(i / Math.max(1, arr.length - 1)) * 100}%`}
          stopColor={l.color || "#003466"}
        />
      ))}
    </linearGradient>
  );

  const donePath = smoothPathThrough(trailPts.slice(0, currentIdx + 1));
  const aheadPath = smoothPathThrough(trailPts.slice(currentIdx));

  /* серпантин: полная тропа + пройденный участок до текущего узла */
  const serpFullPath = `M ${serpPts.map((p) => `${p.x} ${p.y}`).join(" L ")}`;
  const serpDonePath = `M ${serpPts
    .slice(0, currentIdx + 1)
    .map((p) => `${p.x} ${p.y}`)
    .join(" L ")}`;

  const sealSizeFor = (state) => (state === "current" ? 76 : 62);
  const dateFor = (level) => dateByLevelId.get(Number(level.id)) || null;

  /* Кластеры близких узлов (пропорциональные дистанции сжимают старт
     в плотную группу) чередуем СВЕРХ/СНИЗ от тропы и сужаем колонку
     подписи до «своего» сегмента со сдвигом — подписи не слипаются,
     как на метро-схемах. Печать всегда остаётся НА тропе.

     ПИКСЕЛИ, НЕ ЮНИТЫ: сдвиги считаются в px реального контейнера
     (k = measuredW / geoWidth), соседи — ПРОСТРАНСТВЕННЫЕ по x,
     в серпантине — в пределах СВОЕГО ряда (путь разворачивается:
     верхний ряд идёт справа налево, «сосед по последовательности»
     здесь — не сосед по горизонтали). Это чинит наезд подписей
     «Золотой/Сибирский» при 900px и уже при 768px. */
  const activePts = mode === "serp" ? serpPts : trailPts;
  const geoWidth = mode === "serp" ? SERP_GEO.width : TRAIL_GEO.width;
  const geoRef = useRef(null);
  const measuredW = useBoxWidth(geoRef, mode);
  const labelGeom = useMemo(() => {
    const FULL_W = 152;
    const TIGHT_W = 126;
    const k = measuredW > 0 ? measuredW / geoWidth : 1;
    const W = measuredW > 0 ? measuredW : geoWidth;
    const res = new Array(n).fill(null);
    /* ряды: серпантин — нижний (0..2) и верхний (3..5); тропа — один */
    const rows = [];
    if (mode === "serp") {
      rows.push([...Array(Math.min(3, n)).keys()]);
      if (n > 3) rows.push([...Array(n - 3).keys()].map((j) => j + 3));
    } else {
      rows.push([...Array(n).keys()]);
    }
    let last = "below";
    for (const row of rows) {
      const sortedRow = [...row].sort(
        (a, b) => activePts[a].x - activePts[b].x,
      );
      sortedRow.forEach((i, j) => {
        const x = activePts[i].x * k;
        const prevX = j > 0 ? activePts[sortedRow[j - 1]].x * k : null;
        const nextX =
          j < sortedRow.length - 1 ? activePts[sortedRow[j + 1]].x * k : null;
        const gL = prevX == null ? Infinity : x - prevX;
        const gR = nextX == null ? Infinity : nextX - x;
        const tight = Math.min(gL, gR) < 175;
        const dir = tight ? (last === "below" ? "above" : "below") : "below";
        if (tight) last = dir;
        else last = "below";
        const w = tight ? TIGHT_W : FULL_W;
        let left = x - w / 2;
        if (prevX != null) left = Math.max(left, (prevX + x) / 2 + 6);
        if (nextX != null) left = Math.min(left, (x + nextX) / 2 - w - 6);
        left = Math.min(Math.max(left, 8), W - w - 8);
        res[i] = { dir, w, shift: Math.round(left - (x - w / 2)) };
      });
      last = "below";
    }
    return res;
  }, [activePts, n, geoWidth, measuredW, mode]);

  /* Узел тропы/серпантина: общий рендер; печать на тропе, подписи —
     своей колонкой (ширина/сдвиг посчитаны выше). Метки «Старт»/
     «Вершина» задают направление маршрута без стрелок. */
  const renderNode = (level, i, pt) => {
    const state = nodeState(i);
    const size = sealSizeFor(state);
    const { dir, w, shift } = labelGeom[i] || {
      dir: "below",
      w: 152,
      shift: 0,
    };
    return (
      <li
        key={level.id ?? i}
        className={styles.node}
        data-state={state}
        data-dir={dir === "above" ? "above" : undefined}
        style={{
          left: `${(pt.x / geoWidth) * 100}%`,
          top:
            dir === "above" ? `${pt.y + size / 2}px` : `${pt.y - size / 2}px`,
          "--node-color": level.color || "#003466",
        }}
      >
        <SealPlate
          level={level}
          state={state}
          size={size}
          finish={finishForIndex(i, n)}
        />
        <div
          className={styles.nodeLabels}
          style={{ width: `${w}px`, transform: `translateX(${shift}px)` }}
        >
          {i === 0 && n > 1 && <span className={styles.nodeMark}>Старт</span>}
          {i === n - 1 && n > 1 && (
            <span className={styles.nodeMark}>Вершина</span>
          )}
          <h3 className={styles.nodeName}>{level.name}</h3>
          <NodeMeta
            level={level}
            state={state}
            date={dateFor(level)}
            hereText="Вы здесь"
          />
        </div>
      </li>
    );
  };

  return (
    <section className={styles.ladder} aria-label="Лестница уровней клуба">
      <div className={styles.head}>
        <div className={styles.headText}>
          <h2 className={styles.title}>Путь сибирского льва</h2>
          <p className={styles.subtitle}>
            От первой ступени до высшего звания клуба
          </p>
        </div>
        {done > 0 ? (
          <span className={styles.chip}>
            Освоено {done} из {n} · {fmt(lifetimePoints)}{" "}
            {pluralizePoints(lifetimePoints)}
          </span>
        ) : (
          <span className={styles.chip}>Старт пути · 1-я из {n}</span>
        )}
      </div>

      <div className={styles.card} style={{ "--level-color": curColor }}>
        {/* шапка карточки: слева — сводка пути, справа — мост к призам
            ступеней на странице правил (якорь там уже есть) */}
        <div className={styles.cardRow}>
          <p className={styles.routeSummary}>
            {done > 0
              ? `Пройдено ${done} ${pluralizeSteps(done)} · до «${sorted[n - 1]?.name}» — ${fmt(
                  Math.max(
                    0,
                    Number(sorted[n - 1]?.minPoints) - lifetimePoints,
                  ),
                )} ${pluralizePoints(
                  Math.max(
                    0,
                    Number(sorted[n - 1]?.minPoints) - lifetimePoints,
                  ),
                )}`
              : "Первые баллы откроют вторую ступень"}
          </p>
          {hasPrizes && (
            <Link
              to="/levels#prizes"
              className={styles.prizesLink}
              title="Призы всех ступеней — на странице правил"
            >
              Призы ступеней
            </Link>
          )}
        </div>

        {mode === "curve" ? (
          <div className={styles.trailBox} ref={geoRef}>
            {/* фон — сгенерированная картина сибирского хребта
                (CSS, .trailBox::before + оверлеи ::after); тропа — svg */}
            <svg
              className={styles.trailSvg}
              viewBox={`0 0 ${TRAIL_GEO.width} ${TRAIL_GEO.height}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              focusable="false"
            >
              <defs>{trailGrad}</defs>

              {/* тропа: впереди пунктир, позади — цвета ступеней */}
              {currentIdx < n - 1 && (
                <path
                  className={styles.trailAhead}
                  d={aheadPath}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <path
                className={styles.trailDone}
                d={donePath}
                stroke={`url(#${trailGradId})`}
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            <ol className={styles.trail} role="list">
              {sorted.map((level, i) => renderNode(level, i, trailPts[i]))}
            </ol>

            {/* карточка ближайшей награды — мост к якорю призов на
                странице правил; иконка-ПОДАРОК (не звезда) */}
            {nextLevel && (
              <Link to="/levels#prizes" className={styles.rewardCard}>
                <Gift
                  size={15}
                  className={styles.rewardIcon}
                  aria-hidden="true"
                />
                <div>
                  <p className={styles.rewardKicker}>Следующая награда</p>
                  <p className={styles.rewardTitle}>
                    {shortPrize(nextLevel.prize) ||
                      `бонус +${nextLevel.bonusPercent || 0}%`}
                    {" · "}
                    через {fmt(left)} {pluralizePoints(left)}
                  </p>
                </div>
              </Link>
            )}
          </div>
        ) : mode === "serp" ? (
          /* серпантин ≤1100 px: направление задают метки «Старт»/«Вершина»
             у крайних узлов — стрелки поворота больше не нужны */
          <div className={styles.serpBox} ref={geoRef}>
            <svg
              className={styles.serpSvg}
              viewBox={`0 0 ${SERP_GEO.width} ${SERP_GEO.height}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              focusable="false"
            >
              <defs>{trailGrad}</defs>

              {/* впереди — пунктир, позади — цвета ступеней */}
              {currentIdx < n - 1 && (
                <path
                  className={styles.trailAhead}
                  d={serpFullPath}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <path
                className={styles.trailDone}
                d={serpDonePath}
                stroke={`url(#${trailGradId})`}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            <ol className={styles.serp} role="list">
              {sorted.map((level, i) => renderNode(level, i, serpPts[i]))}
            </ol>
          </div>
        ) : (
          /* мобильная вертикальная тропа: узлы слева, подписи справа */
          <ol className={styles.rail} role="list">
            {sorted.map((level, i) => {
              const state = nodeState(i);
              return (
                <li
                  key={level.id ?? i}
                  className={styles.railRow}
                  data-state={state}
                  style={{ "--node-color": level.color || "#003466" }}
                >
                  <SealPlate
                    level={level}
                    state={state}
                    size={state === "current" ? 64 : 52}
                    finish={finishForIndex(i, n)}
                  />
                  <div className={styles.railBody}>
                    {i === 0 && n > 1 && (
                      <span className={styles.nodeMark}>Старт</span>
                    )}
                    {i === n - 1 && n > 1 && (
                      <span className={styles.nodeMark}>Вершина</span>
                    )}
                    <h3 className={styles.nodeName}>{level.name}</h3>
                    <NodeMeta
                      level={level}
                      state={state}
                      date={dateFor(level)}
                      hereText="Вы здесь"
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {/* Спека, раздел 3: под тропой — лента переходов по уровням
            (LevelHistory: «12 ноя: Бронзовый лев → Серебряный лев») и
            призы, реально выданные за уровни (AwardedPrize: один приз
            на уровень, один раз). Никаких privileges[0] — только факты. */}
        {(levelTransitions.length > 0 || awardedPrizesList.length > 0) && (
          <div className={styles.trailFacts}>
            {levelTransitions.length > 0 && (
              <div className={styles.trailFactGroup}>
                <p className={styles.trailFactLabel}>Переходы</p>
                <ul className={styles.trailFactList}>
                  {levelTransitions.map((t) => (
                    <li key={`tr-${t.id}`} className={styles.trailFactItem}>
                      <span className={styles.trailFactDate}>{t.dateText}</span>
                      {t.fromName ? `${t.fromName} → ` : ""}
                      <span className={styles.trailFactTo}>{t.toName}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {awardedPrizesFacts.length > 0 && (
              <div className={styles.trailFactGroup}>
                <p className={styles.trailFactLabel}>Призы за уровни</p>
                <ul className={styles.trailFactList}>
                  {awardedPrizesFacts.map((p) => (
                    <li key={`pr-${p.id}`} className={styles.trailFactItem}>
                      <Gift
                        size={13}
                        className={styles.trailFactGift}
                        aria-hidden="true"
                      />
                      <span className={styles.trailFactTo}>{p.prize}</span>
                      <span className={styles.trailFactDate}>
                        за «{p.levelName}» · {p.dateText}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* подвал карточки: правило накопления + мост к правилам баллов */}
        <div className={styles.cardFooter}>
          <p className={styles.legend}>
            Ступень определяется накопленными за всё время баллами — покупки в
            магазине её не снижают
          </p>
          <Link to="/levels" className={styles.collectLink}>
            Как копить баллы
          </Link>
        </div>
      </div>
    </section>
  );
};

/* «3 ступени» — для сводки пути в шапке карточки. */
const pluralizeSteps = (num) => {
  const m10 = num % 10;
  const m100 = num % 100;
  if (m100 >= 11 && m100 <= 14) return "ступеней";
  if (m10 === 1) return "ступень";
  if (m10 >= 2 && m10 <= 4) return "ступени";
  return "ступеней";
};

export default LevelLadder;
