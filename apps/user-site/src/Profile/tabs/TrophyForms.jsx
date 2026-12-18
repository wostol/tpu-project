import React, { useId } from "react";
import lionMaskUrl from "../../image/lion/lion-mask.png";
import { GHOST_STEEL, lionRamp } from "../lionFinishes";

/*
 * TrophyForms v10 — силуэты предметов полки трофеев.
 *
 * ФОРМЫ (Achievement.form): cup (звания, топ-турниры), medal (победы/
 * призы), badge (серии стартов), plaque (ручные). Высота = вес заслуги.
 *
 * v10 — ЕДИНАЯ ГРАММАТИКА «ПОЛУЧЕНО/ЦЕЛЬ» (один ghost-способ, не два):
 *   получено — предмет ЦЕЛИКОМ: слоновая кость + ЛЕВ МЕТАЛЛОМ
 *              (параметрическая рампа из цвета ачивки — lionRamp, тот
 *              же свет, что у печатей LionSeal: синхрон с палитрой);
 *   цель     — ТОТ ЖЕ предмет в muted-стали ~55 % (GHOST_STEEL — тот же
 *              способ, что у ghost-печатей тропы: «приглушённое
 *              настоящее», не контур-заглушка). Пунктирное основание
 *              слота («место зарезервировано») — в CSS .slotContour.
 *
 * Гравировка-лев — ФИРМЕННЫЙ сплошной силуэт (lion-mask.png v10 — БЕЗ
 * вырезов): на кубке, диске медали, щите и рамке грамоты стоит тот же
 * лев, что и на тропе. Гравюрных штрихов поверх рисунка больше нет.
 */

/* Гравировка-лев: фирменный силуэт через SVG-маску, МЕТАЛЛ-градиент
 * цвета приза (получено) или muted-сталь (цель-ghost). */
const LionMark = ({ x, y, size, ramp, earned }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const maskId = `lion-${uid}`;
  const gradId = `lionmetal-${uid}`;
  const half = size / 2;
  const stops = ramp || (earned ? null : GHOST_STEEL.stops);
  return (
    <g>
      <defs>
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          x={x - half}
          y={y - half}
          width={size}
          height={size}
        >
          <image
            href={lionMaskUrl}
            x={x - half}
            y={y - half}
            width={size}
            height={size}
            preserveAspectRatio="xMidYMid meet"
          />
        </mask>
        {stops && (
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            {stops.map(([off, c]) => (
              <stop key={off} offset={off} stopColor={c} />
            ))}
          </linearGradient>
        )}
      </defs>
      <rect
        x={x - half}
        y={y - half}
        width={size}
        height={size}
        fill={stops ? `url(#${gradId})` : "currentColor"}
        mask={`url(#${maskId})`}
      />
    </g>
  );
};

const BODY = "#EAF0F7"; // слоновая кость «металла» приза
const EDGE = "rgba(0,29,58,0.42)"; // кант/фасеты
const GHOST_EDGE = "rgba(0,29,58,0.30)"; // кант ghost-предмета

/* ── КУБОК: чаша с ручками, ножка, база. Лев на чаше. ────────────────── */
const CupForm = ({ earned, color }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const ghostGradId = `cupghost-${uid}`;
  const body = earned ? BODY : null; /* ghost: градиент сталей */
  const stroke = earned ? EDGE : GHOST_EDGE;
  return (
    <svg
      width="92"
      height="128"
      viewBox="0 0 92 128"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={ghostGradId} x1="0" y1="0" x2="1" y2="1">
          {GHOST_STEEL.stops.map(([off, c]) => (
            <stop key={off} offset={off} stopColor={c} />
          ))}
        </linearGradient>
      </defs>
      <g opacity={earned ? 1 : GHOST_STEEL.opacity}>
        {/* чаша */}
        <path
          d="M22 12 h48 v32 a24 24 0 0 1 -48 0 Z"
          fill={earned ? body : `url(#${ghostGradId})`}
          stroke={stroke}
          strokeWidth={1.6}
        />
        {/* ручки-ушки */}
        <path
          d="M22 20 H12 a8 8 0 0 0 8 14 h2 M70 20 h10 a8 8 0 0 1 -8 14 h-2"
          fill="none"
          stroke={stroke}
          strokeWidth={1.6}
          strokeLinecap="round"
        />
        {/* кромка чаши */}
        <rect
          x="22"
          y="10"
          width="48"
          height="4"
          rx="2"
          fill={earned ? body : `url(#${ghostGradId})`}
          stroke={stroke}
          strokeWidth={1.2}
        />
        {/* ножка */}
        <path
          d="M41 66 h10 v20 h-10 Z"
          fill={earned ? body : `url(#${ghostGradId})`}
          stroke={stroke}
          strokeWidth={1.4}
        />
        <path
          d="M46 66 h0 M37 86 h18 v4 h-18 Z"
          fill={earned ? body : `url(#${ghostGradId})`}
          stroke={stroke}
          strokeWidth={1.2}
        />
        {/* база */}
        <path
          d="M31 90 h30 l7 24 a3 3 0 0 1 -3 4 H27 a3 3 0 0 1 -3 -4 Z"
          fill={earned ? body : `url(#${ghostGradId})`}
          stroke={stroke}
          strokeWidth={1.6}
        />
        {/* гравировка-лев на чаше: металл (получено) / muted-сталь (цель) */}
        <LionMark
          x={46}
          y={38}
          size={40}
          ramp={earned ? lionRamp(color) : GHOST_STEEL.stops}
        />
      </g>
    </svg>
  );
};

/* ── МЕДАЛЬ НА ЛЕНТЕ: лента цветом ачивки + диск. Лев на диске. ────────── */
const MedalForm = ({ earned, color }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const ghostGradId = `medghost-${uid}`;
  const ribbonGradId = `medrib-${uid}`;
  const ribbon = earned ? color : null;
  return (
    <svg
      width="72"
      height="92"
      viewBox="0 0 72 92"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={ghostGradId} x1="0" y1="0" x2="1" y2="1">
          {GHOST_STEEL.stops.map(([off, c]) => (
            <stop key={off} offset={off} stopColor={c} />
          ))}
        </linearGradient>
        <linearGradient id={ribbonGradId} x1="0" y1="0" x2="1" y2="1">
          {(earned
            ? [
                ["0%", color],
                ["100%", color],
              ]
            : GHOST_STEEL.stops
          ).map(([off, c]) => (
            <stop key={off} offset={off} stopColor={c} />
          ))}
        </linearGradient>
      </defs>
      <g opacity={earned ? 1 : GHOST_STEEL.opacity}>
        {/* лента (две полосы) */}
        <path
          d="M26 0 h10 l3 26 h-10 Z"
          fill={`url(#${ribbonGradId})`}
          stroke={earned ? EDGE : GHOST_EDGE}
          strokeWidth={1}
        />
        <path
          d="M46 0 h-10 l-3 26 h10 Z"
          fill={`url(#${ribbonGradId})`}
          stroke={earned ? EDGE : GHOST_EDGE}
          strokeWidth={1}
        />
        {/* диск */}
        <circle
          cx={36}
          cy={58}
          r={26}
          fill={earned ? BODY : `url(#${ghostGradId})`}
          stroke={earned ? EDGE : GHOST_EDGE}
          strokeWidth={1.6}
        />
        <circle
          cx={36}
          cy={58}
          r={21.5}
          fill="none"
          stroke={earned ? EDGE : GHOST_EDGE}
          strokeWidth={0.8}
        />
        <LionMark
          x={36}
          y={58}
          size={32}
          ramp={earned ? lionRamp(color) : GHOST_STEEL.stops}
        />
      </g>
    </svg>
  );
};

/* ── ЗНАЧОК/НАШИВКА: щит со строчкой по краю. Лев в центре. ───────────── */
const BadgeForm = ({ earned, color }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const ghostGradId = `badgeghost-${uid}`;
  const stroke = earned ? color : GHOST_EDGE;
  return (
    <svg
      width="60"
      height="60"
      viewBox="0 0 60 60"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={ghostGradId} x1="0" y1="0" x2="1" y2="1">
          {GHOST_STEEL.stops.map(([off, c]) => (
            <stop key={off} offset={off} stopColor={c} />
          ))}
        </linearGradient>
      </defs>
      <g opacity={earned ? 1 : GHOST_STEEL.opacity}>
        {/* щит */}
        <path
          d="M30 4 L50 11 V29 Q50 44 30 54 Q10 44 10 29 V11 Z"
          fill={earned ? BODY : `url(#${ghostGradId})`}
          stroke={stroke}
          strokeWidth={1.6}
        />
        {/* строчка края */}
        <path
          d="M30 9 L45 15 V29 Q45 40 30 48 Q15 40 15 29 V15 Z"
          fill="none"
          stroke={stroke}
          strokeWidth={1}
          strokeDasharray="3 3"
          strokeLinecap="round"
          opacity={earned ? 0.5 : 0.85}
        />
        <LionMark
          x={30}
          y={29}
          size={28}
          ramp={earned ? lionRamp(color) : GHOST_STEEL.stops}
        />
      </g>
    </svg>
  );
};

/* ── ГРАМОТА/ПЛАШКА: рамка, лев слева, строки справа. ─────────────────── */
const PlaqueForm = ({ earned, color }) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const ghostGradId = `plqghost-${uid}`;
  const line = earned ? "rgba(0,29,58,0.30)" : GHOST_EDGE;
  return (
    <svg
      width="84"
      height="56"
      viewBox="0 0 84 56"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={ghostGradId} x1="0" y1="0" x2="1" y2="1">
          {GHOST_STEEL.stops.map(([off, c]) => (
            <stop key={off} offset={off} stopColor={c} />
          ))}
        </linearGradient>
      </defs>
      <g opacity={earned ? 1 : GHOST_STEEL.opacity}>
        <rect
          x="5"
          y="7"
          width="74"
          height="42"
          rx="4"
          fill={earned ? BODY : `url(#${ghostGradId})`}
          stroke={earned ? EDGE : GHOST_EDGE}
          strokeWidth={1.6}
        />
        <rect
          x="10"
          y="12"
          width="64"
          height="32"
          rx="2"
          fill="none"
          stroke={earned ? EDGE : GHOST_EDGE}
          strokeWidth={0.8}
        />
        <LionMark
          x={26}
          y={28}
          size={29}
          ramp={earned ? lionRamp(color) : GHOST_STEEL.stops}
        />
        <g fill={line}>
          <rect x="44" y="20" width="26" height="2.4" rx="1.2" />
          <rect x="44" y="27" width="20" height="2.4" rx="1.2" />
          <rect x="44" y="34" width="14" height="2.4" rx="1.2" />
        </g>
      </g>
    </svg>
  );
};

const FORMS = {
  cup: CupForm,
  medal: MedalForm,
  badge: BadgeForm,
  plaque: PlaqueForm,
};

/* Совместимость со старой витриной (без поля form): категория → силуэт. */
export const FORM_BY_CATEGORY = {
  level: "cup",
  activity: "badge",
  study: "plaque",
};

export const TrophyForm = ({ form, category, earned, color, className }) => {
  const kind = FORMS[form] ? form : FORM_BY_CATEGORY[category] || "badge";
  const Svg = FORMS[kind];
  return (
    <span className={className} aria-hidden="true">
      <Svg earned={!!earned} color={color || "#003466"} />
    </span>
  );
};

export default TrophyForm;
