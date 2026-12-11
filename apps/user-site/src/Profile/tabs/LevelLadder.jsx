import React, { useEffect, useMemo, useState, useId } from "react";
import styles from "./LevelLadder.module.css";
import { useProfileData } from "../ProfileDataContext";
import { pluralizePoints } from "./pointsUtils";
import { lionStageForIndex } from "../lionStages";
import { Check, ChevronDown, Lock } from "./icons";

/*
 * «ПУТЬ СИБИРСКОГО ЛЬВА» — метро-тропа уровней (концепт v2).
 *
 * Линейный прогресс-бар и дубль CTA из блока УДАЛЕНЫ: локальный прогресс
 * живёт в кольце hero, здесь — весь путь сразу:
 *   - горизонтальная тропа с лёгким восхождением вправо (нарратив
 *     «путь вверх к Сибирскому льву»), 6 узлов по Level.minPoints;
 *     узлы сидят НА линии, никаких пьедесталов-прямоугольников;
 *   - узел = герб-бейдж клуба (LION_STAGES из lionsib.svg): львёнок
 *     РАСТЁТ по мере накопления баллов — newborn на «Регистрации»,
 *     полный Сибирский лев на вершине; у пройденных — фактический
 *     цвет герба + галочка + дата из LevelHistory («13 июл»),
 *     текущий — крупнее, свечение цветом уровня и метка «Вы здесь»
 *     (НЕ зелёным: зелёный занят валютой), будущий — обесцвечен с
 *     пунктирным ободом и замком, minPoints показан целью;
 *   - тропа позади залита градиентом цветов пройденных уровней,
 *     впереди — пунктир: «сколько позади / сколько впереди» без чисел;
 *   - приз (Level.prize) раскрывается по тапу (кнопка c aria-expanded);
 *     у будущих — «приз откроется на ступени»;
 *   - номера «УРОВЕНЬ 01…06» и карусельные стрелки УБРАНЫ — позиция на
 *     тропе сама задаёт порядок; на мобильном тропa вертикальная
 *     (узлы слева, названия справа) — естественнее карусели.
 *
 * Уровень считается по lifetimePoints (накопленный итог, не баланс):
 * покупка мерча не понижает ступень — правило подписано под тропой.
 */

const fmt = (n) => Number(n || 0).toLocaleString("ru-RU");

/* «1 ступень / 2 ступени / 5 ступеней» */
const pluralizeStairs = (n) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return "ступеней";
  if (m10 === 1) return "ступень";
  if (m10 >= 2 && m10 <= 4) return "ступени";
  return "ступеней";
};

/* «13 июл» — дата перехода на ступень (минуты избыточны). */
const formatStepDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d
    .toLocaleDateString("ru-RU", { day: "numeric", month: "short" })
    .replace(/\.$/, "");
};

/* Геометрия тропы: viewBox 1000×H, узлы восходят слева направо. */
const TRAIL_W = 1000;
const GEO = { height: 400, yBottom: 210, yTop: 96 };

const useLayoutMode = () => {
  const [mode, setMode] = useState("trail");
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 900px)");
    const update = () => setMode(mq.matches ? "rail" : "trail");
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return mode;
};

/* Печать-герб: бейдж стадии льва; галочка на пройденной, замок на будущей. */
const Seal = ({ level, state, size, stageSrc }) => {
  const color = level?.color || "#003466";
  return (
    <div className={styles.seal} style={{ "--node-color": color }}>
      <img
        className={styles.sealImg}
        src={stageSrc}
        alt=""
        width={size}
        height={size}
        aria-hidden="true"
        draggable={false}
        loading="lazy"
        decoding="async"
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

/* Приз уровня: раскрывается по тапу (aria-expanded), у будущих — тихий серый. */
const PrizeDisclosure = ({ level, state }) => {
  const [open, setOpen] = useState(false);
  const prizeId = `prize-${level?.id ?? level?.code ?? "x"}`;

  if (state === "future") {
    return <p className={styles.nodePrizeMuted}>Приз откроется на ступени</p>;
  }
  if (!level?.prize) return null;

  return (
    <>
      <button
        type="button"
        className={styles.prizeToggle}
        aria-expanded={open}
        aria-controls={prizeId}
        onClick={() => setOpen((v) => !v)}
      >
        Приз
        <ChevronDown size={12} className={styles.prizeChev} />
      </button>
      {open && (
        <p id={prizeId} className={styles.nodePrize}>
          {level.prize}
        </p>
      )}
    </>
  );
};

const LevelLadder = () => {
  const { allLevels, lifetimePoints, currentLevel, levelHistory } =
    useProfileData();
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

  if (n === 0 || currentIdx < 0) return null;

  const done = currentIdx; // ступени строго позади текущей
  const reached = currentIdx + 1; // «текущая — N-я из …»
  const chipText =
    done > 0
      ? `Освоено ${done} ${pluralizeStairs(done)} · текущая — ${reached}-я из ${n}`
      : `Текущая — стартовая, 1-я из ${n}`;

  const curColor = sorted[currentIdx]?.color || "#003466";

  /* Геометрия узлов: центры по колонкам тропы с восхождением вправо. */
  const xAt = (i) => ((i + 0.5) / n) * TRAIL_W;
  const yAt = (i) =>
    n <= 1
      ? GEO.yBottom
      : GEO.yBottom - (i * (GEO.yBottom - GEO.yTop)) / (n - 1);

  const nodeState = (i) =>
    i < currentIdx ? "passed" : i === currentIdx ? "current" : "future";

  /* Тропа позади — градиент цветов пройденных ступеней, впереди — пунктир. */
  const donePoints = sorted
    .slice(0, currentIdx + 1)
    .map((l, i) => `${xAt(i)},${yAt(i)}`)
    .join(" ");
  const aheadPoints =
    currentIdx < n - 1
      ? sorted
          .slice(currentIdx)
          .map((l, i) => `${xAt(currentIdx + i)},${yAt(currentIdx + i)}`)
          .join(" ")
      : null;

  const stampSize = (state) => (state === "current" ? 72 : 56);

  return (
    <section className={styles.ladder} aria-label="Лестница уровней клуба">
      <div className={styles.head}>
        <div className={styles.headText}>
          <h2 className={styles.title}>Путь сибирского льва</h2>
          <p className={styles.subtitle}>
            От первой ступени до высшего звания клуба
          </p>
        </div>
        <span className={styles.chip}>{chipText}</span>
      </div>

      <div
        className={styles.card}
        style={{
          "--cur-x": `${((currentIdx + 0.5) / n) * 100}%`,
          "--level-color": curColor,
        }}
      >
        {mode === "trail" ? (
          <div className={styles.trailBox}>
            <svg
              className={styles.trailSvg}
              viewBox={`0 0 ${TRAIL_W} ${GEO.height}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              focusable="false"
            >
              <defs>
                <linearGradient id={trailGradId} x1="0" y1="0" x2="1" y2="0">
                  {sorted.slice(0, currentIdx + 1).map((l, i, arr) => (
                    <stop
                      key={l.id ?? i}
                      offset={`${(i / Math.max(1, arr.length - 1)) * 100}%`}
                      stopColor={l.color || "#003466"}
                    />
                  ))}
                </linearGradient>
              </defs>

              {aheadPoints && (
                <polyline
                  className={styles.trailAhead}
                  points={aheadPoints}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <polyline
                className={styles.trailDone}
                points={donePoints}
                stroke={`url(#${trailGradId})`}
                vectorEffect="non-scaling-stroke"
              />
            </svg>

            <ol className={styles.trail} role="list">
              {sorted.map((level, i) => {
                const state = nodeState(i);
                const size = stampSize(state);
                const date = dateByLevelId.get(Number(level.id)) || null;
                return (
                  <li
                    key={level.id ?? i}
                    className={styles.node}
                    data-state={state}
                    style={{
                      left: `${((i + 0.5) / n) * 100}%`,
                      top: `${yAt(i) - size / 2}px`,
                      width: `${100 / n}%`,
                      "--node-color": level.color || "#003466",
                    }}
                  >
                    <Seal
                      level={level}
                      state={state}
                      size={size}
                      stageSrc={lionStageForIndex(i, n)}
                    />
                    <h3 className={styles.nodeName}>{level.name}</h3>
                    <NodeMeta
                      level={level}
                      state={state}
                      date={date}
                      hereText="Вы здесь"
                    />
                    <PrizeDisclosure level={level} state={state} />
                  </li>
                );
              })}
            </ol>
          </div>
        ) : (
          /* мобильная вертикальная тропa: узлы слева, названия справа */
          <ol className={styles.rail} role="list">
            {sorted.map((level, i) => {
              const state = nodeState(i);
              const date = dateByLevelId.get(Number(level.id)) || null;
              return (
                <li
                  key={level.id ?? i}
                  className={styles.railRow}
                  data-state={state}
                  style={{ "--node-color": level.color || "#003466" }}
                >
                  <Seal
                    level={level}
                    state={state}
                    size={state === "current" ? 64 : 52}
                    stageSrc={lionStageForIndex(i, n)}
                  />
                  <div className={styles.railBody}>
                    <h3 className={styles.nodeName}>{level.name}</h3>
                    <NodeMeta
                      level={level}
                      state={state}
                      date={date}
                      hereText="Вы здесь"
                    />
                    <PrizeDisclosure level={level} state={state} />
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        {/* легенда пути — правило программы, один раз на экран */}
        <p className={styles.legend}>
          Ступень определяется накопленными за всё время баллами — покупки в
          магазине её не снижают
        </p>
      </div>
    </section>
  );
};

export default LevelLadder;
