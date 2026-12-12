import React, { useId } from "react";
import lionMaskUrl from "../image/lion/lion-mask.png";
import lionDetailUrl from "../image/lion/lion-detail.png";
import {
  LION_DISC,
  GHOST_STEEL,
  finishStops,
  finishSign,
} from "./lionFinishes";

/*
 * LionSeal v10 — медальон «один рычащий лев, шесть отделок»
 * (параметрическая система света).
 *
 * АССЕТЫ (v10, пересобраны из user-2 — БЕЗ гравюры):
 *   lion-mask.png   — СПЛОШНОЙ белый силуэт: глаз/пасть НЕ вырезаны
 *                     (в v9 вырезы просвечивали диском — «синие глаза»);
 *   lion-detail.png — чистая светотень (грива темнее, морда светлее,
 *                     черты — мягкие тёмные пятна) БЕЗ единой линии
 *                     гравировки поверх рисунка.
 *
 * ЧТО УШЛО ИЗ v6-v9:
 *   - контурная гравировка первой ступени: «Регистрация» теперь
 *     ПОЛНОЦЕННЫЙ СТАЛЬНОЙ металл (тот же путь отрисовки, что у всех);
 *   - ОРИГИНАЛЬНАЯ эмблема у «Сибирского»: вершина — ПИК ЯРКОСТИ
 *     (лучистая слоновая кость) с КОРОНОЙ и золотой каймой, а не
 *     «платина + корона» — отдельный класс света (свечение за львом);
 *   - три полосы блика: у каждой отделки ОДИН specular (52%).
 *
 * ЗНАКИ ФОРМЫ (читаются с 32px, «определи ступень взглядом»):
 *   платина  — ВНУТРЕННЕЕ КОЛЬЦО-оправа (двойной рант диска);
 *   сибирский — КОРОНА над львом + ЗОЛОТАЯ кайма + свечение.
 *
 * GHOST — единственный способ «цель/будущее»: тот же лев в muted-стали
 * на ~55 % (тропа, полка — один и тот же ghost, см. TrophyForms).
 *
 * Медальон = диск-КОНСТАНТА (фирменный синий градиент) + лев в отделке
 * ступени; цвет отделки вычисляется из Level.color (B-023) на лету.
 *
 * Не иконка, а графика: aria-hidden по умолчанию — смысл всегда
 * продублирован текстом рядом (доступность, дальтоники).
 */

const LionSeal = ({
  finish = "gold",
  color = "#003466",
  size = 84,
  fill = false,
  ghost = false,
  className,
  alt = "",
}) => {
  /* fill: размеры задаёт родитель (width/height 100%) — для пропорцио-
     нальных вместилищ (кольцо hero); иначе — пиксельный size */
  const box = fill
    ? { width: "100%", height: "100%" }
    : { width: size, height: size };

  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const discId = `disc-${uid}`;
  const metalId = `metal-${uid}`;
  const glowId = `glow-${uid}`;
  const maskId = `mask-${uid}`;

  const sign = finishSign(finish);
  const isSiberian = sign === "crown";

  const stops = ghost ? GHOST_STEEL.stops : finishStops(finish, color);
  const discStops = ghost ? LION_DISC.ghostStops : LION_DISC.stops;

  /* лев занимает центр медальона с монетным полем ~16 %;
     у Сибирского лев чуть ниже — над ним КОРОНА */
  const ART = isSiberian ? { x: 21, y: 26, w: 78 } : { x: 19, y: 19, w: 82 };

  const discStopEls = discStops.map(([off, c]) => (
    <stop key={off} offset={off} stopColor={c} />
  ));

  return (
    <svg
      className={className}
      style={box}
      viewBox="0 0 120 120"
      aria-hidden={alt ? undefined : true}
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      focusable="false"
    >
      <defs>
        {/* диск-константа: фирменный синий градиент (свет сверху-слева) */}
        <radialGradient id={discId} cx="42%" cy="38%" r="75%">
          {discStopEls}
        </radialGradient>

        {/* металл отделки: ЕДИНАЯ формула из Level.color,
            ОДИН specular (44% → 52% → 58%) */}
        <linearGradient id={metalId} x1="0" y1="0" x2="1" y2="1">
          {stops.map(([off, c]) => (
            <stop key={off} offset={off} stopColor={c} />
          ))}
        </linearGradient>

        {/* свечение Сибирского: отдельный КЛАСС СВЕТА — не отражающий
            металл, а лучистый источник за львом (пик яркости) */}
        <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="rgba(255, 243, 210, 0.55)" />
          <stop offset="55%" stopColor="rgba(255, 236, 190, 0.22)" />
          <stop offset="100%" stopColor="rgba(255, 236, 190, 0)" />
        </radialGradient>

        {/* сплошная маска-силуэт тела (без вырезов) */}
        <mask
          id={maskId}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="120"
          height="120"
        >
          <image
            href={lionMaskUrl}
            x={ART.x}
            y={ART.y}
            width={ART.w}
            height={ART.w}
            preserveAspectRatio="xMidYMid meet"
          />
        </mask>
      </defs>

      {/* ДИСК — константа бренда на всех шести ступенях */}
      <circle cx="60" cy="60" r="57" fill={`url(#${discId})`} />
      {isSiberian ? (
        /* Сибирский: ЗОЛОТАЯ кайма финала (гербовый статус) */
        <circle
          cx="60"
          cy="60"
          r="57.2"
          fill="none"
          stroke={LION_DISC.goldRim}
          strokeWidth="2.2"
          opacity={ghost ? 0.6 : 0.95}
        />
      ) : sign === "bezel" ? (
        /* Платина: ЗНАК ФОРМЫ — двойная оправа: обычная кромка +
           ВНУТРЕННЕЕ КОЛЬЦО. Читается с 32px («у платины лишний рант») */
        <>
          <circle
            cx="60"
            cy="60"
            r="55.5"
            fill="none"
            stroke={LION_DISC.rim}
            strokeWidth="1.4"
          />
          <circle
            cx="60"
            cy="60"
            r="47.5"
            fill="none"
            stroke={
              ghost ? "rgba(200, 216, 231, 0.5)" : "rgba(234, 242, 250, 0.85)"
            }
            strokeWidth="2.6"
          />
        </>
      ) : (
        <circle
          cx="60"
          cy="60"
          r="55.5"
          fill="none"
          stroke={LION_DISC.rim}
          strokeWidth="1.4"
        />
      )}

      {/* Сибирский: СВЕЧЕНИЕ за львом (лучистый класс света, пик) */}
      {isSiberian && !ghost && (
        <circle cx="60" cy="64" r="33" fill={`url(#${glowId})`} />
      )}

      {/* ЛЕВ: сплошная маска + металл ступени + чистая светотень.
          Сталь — тот же путь (полноценный металл, не контур!).
          OVERLAY (не multiply): рельеф гривы читается, металл не
          темнеет. У Сибирского светотень слабее — пик не гасится. */}
      <g opacity={ghost ? GHOST_STEEL.opacity : 1}>
        <g mask={`url(#${maskId})`}>
          <rect
            x="0"
            y="0"
            width="120"
            height="120"
            fill={`url(#${metalId})`}
          />
        </g>
        <image
          href={lionDetailUrl}
          x={ART.x}
          y={ART.y}
          width={ART.w}
          height={ART.w}
          preserveAspectRatio="xMidYMid meet"
          opacity={isSiberian ? 0.6 : 0.85}
          style={{ mixBlendMode: "overlay" }}
        />
      </g>

      {/* Сибирский: КОРОНА над львом — «коронованный знак статуса».
          Три зубца + ободок, золото с плотной обводкой: крупный знак
          читается и в 32px. Ghost — приглушённая, но узнаваемая. */}
      {isSiberian && (
        <g opacity={ghost ? 0.6 : 1}>
          <path
            d="M41.5 24 L41.5 13.5 L48 18.2 L51.5 9.2 L55.5 15.8 L60 7.8 L64.5 15.8 L68.5 9.2 L72 18.2 L78.5 13.5 L78.5 24 Z"
            fill={LION_DISC.goldRim}
            stroke="#8A6201"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
          <rect
            x="41.5"
            y="22.6"
            width="37"
            height="3.4"
            rx="1.4"
            fill={LION_DISC.goldRim}
            stroke="#8A6201"
            strokeWidth="0.9"
          />
        </g>
      )}
    </svg>
  );
};

export default LionSeal;
