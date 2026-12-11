import React, { useId } from "react";
import lionMaskUrl from "../image/lion/lion-mask.png";
import lionDetailUrl from "../image/lion/lion-detail.png";
import lionEngraveUrl from "../image/lion/lion-engraving.png";
import lionOriginalUrl from "../image/lion/lion-original.png";
import {
  LION_DISC,
  GHOST_STEEL,
  finishStops,
  ENGRAVE_STEEL,
} from "./lionFinishes";

/*
 * LionSeal — медальон «один рычащий лев, шесть отделок» (ревизия v6).
 *
 * Геометрия льва — ИСХОДНАЯ гербовая графика клуба (рычащая голова в
 * профиль с рваной гривой), приведённая к ассетам:
 *   lion-mask.png      — монохромная маска-силуэт (БЕЛЫЙ непрозрачный
 *                        лев на прозрачном фоне: в SVG-маске виден белый,
 *                        тёмный силуэт гасил металл — львы темнели);
 *   lion-detail.png    — гравюрная светотень (грива-масса темнее,
 *                        морда/пряди светлее) — кладётся OVERLAY поверх
 *                        металла: рельеф чеканки БЕЗ общего затемнения
 *                        (multiply затемнял весь силуэт);
 *   lion-engraving.png — линейный контур (отделка «Регистрация»);
 *   lion-original.png  — ОРИГИНАЛЬНАЯ эмблема клуба целиком (синий
 *                        градиент, кольцо с надписью «ТОМСКИЙ ПОЛИТЕХ ·
 *                        СИБИРСКИЕ ЛЬВЫ») — отделка «Сибирский».
 *
 * Медальон = диск-КОНСТАНТА (фирменный синий градиент, как родной фон
 * оригинальной эмблемы: яркая сталь → глубокий navy) + лев в отделке
 * ступени. Цвет отделки вычисляется из Level.color (B-023) на лету —
 * правка оттенка в админ-CRUD перекрашивает все медальоны сразу.
 *
 * СИБИРСКИЙ — «в роли оригинального SVG»: эмблема клуба как есть, не
 * обрезаем, с надписью; статус финала — только ЗОЛОТАЯ КАЙМА вокруг
 * («королевский»), без короны и без стальной переотделки. Ghost —
 * приглушённый оригинал (~65 %) + замок-бейдж поверх.
 *
 * ghost — «будущее = приглушённое настоящее»: тот же лев, muted-сталь,
 * ~55 % opacity. Никаких пунктирных рамок: выключенный предмет, а не
 * схема-загружаемость. Замок-бейдж кладёт вызывающий компонент поверх.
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
  const maskId = `mask-${uid}`;
  const backId = `back-${uid}`;
  const engId = `eng-${uid}`;
  const blurId = `blur-${uid}`;

  const stops = ghost ? GHOST_STEEL.stops : finishStops(finish, color);
  const discStops = ghost ? LION_DISC.ghostStops : LION_DISC.stops;
  const isEngrave = finish === "engrave" && !ghost;
  const isSiberian = finish === "siberian";

  /* лев занимает центр медальона с монетным полем ~16 % */
  const ART = { x: 19, y: 19, w: 82 };
  /* увеличенный силуэт — мягкая стальная аура гравировки */
  const BACK = { x: 16.6, y: 16.6, w: 87 };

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

        {/* металл отделки: стопы из Level.color, свет сверху-слева */}
        <linearGradient id={metalId} x1="0" y1="0" x2="1" y2="1">
          {stops.map(([off, c]) => (
            <stop key={off} offset={off} stopColor={c} />
          ))}
        </linearGradient>

        {/* мягкий блюр ауры гравировки */}
        <filter id={blurId} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="1.5" />
        </filter>

        {/* маска-силуэт тела */}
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

        {/* увеличенный силуэт — аура за кромкой */}
        <mask
          id={backId}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="120"
          height="120"
        >
          <image
            href={lionMaskUrl}
            x={BACK.x}
            y={BACK.y}
            width={BACK.w}
            height={BACK.w}
            preserveAspectRatio="xMidYMid meet"
          />
        </mask>

        {/* линейный контур — отделка «Регистрация» */}
        <mask
          id={engId}
          maskUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="120"
          height="120"
        >
          <image
            href={lionEngraveUrl}
            x={ART.x}
            y={ART.y}
            width={ART.w}
            height={ART.w}
            preserveAspectRatio="xMidYMid meet"
          />
        </mask>
      </defs>

      {/* ДИСК — константа бренда на всех шести ступенях. У Сибирского
          кромка ЗОЛОТАЯ (гербовый финал отличим от платины на любом
          размере, включая ghost) */}
      <circle cx="60" cy="60" r="57" fill={`url(#${discId})`} />
      {isSiberian ? (
        <circle
          cx="60"
          cy="60"
          r="57.2"
          fill="none"
          stroke={LION_DISC.goldRim}
          strokeWidth="2.2"
          opacity={ghost ? 0.6 : 0.95}
        />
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

      {isSiberian ? (
        /* СИБИРСКИЙ: оригинальная эмблема клуба КАК ЕСТЬ — кольцо с
           надписью «ТОМСКИЙ ПОЛИТЕХ · СИБИРСКИЕ ЛЬВЫ», родной синий
           градиент. Не обрезаем, не переокрашиваем: корону убрали,
           «королевскость» несёт золотая кайма. Ghost — приглушённый
           оригинал: надпись обещания читается даже выключенной. */
        <image
          href={lionOriginalUrl}
          x="3"
          y="3"
          width="114"
          height="114"
          preserveAspectRatio="xMidYMid meet"
          opacity={ghost ? GHOST_STEEL.siberianOpacity : 1}
        />
      ) : isEngrave ? (
        /* РЕГИСТРАЦИЯ: гравировка — тонкий контур, без заливки.
           Силуэт держит мягкая стальная аура за кромкой + лёгкий
           намёк заливки. */
        <>
          <g mask={`url(#${backId})`} filter={`url(#${blurId})`} opacity="0.2">
            <rect x="0" y="0" width="120" height="120" fill={ENGRAVE_STEEL} />
          </g>
          <g
            mask={`url(#${maskId})`}
            opacity={ghost ? GHOST_STEEL.opacity : 0.05}
          >
            <rect x="0" y="0" width="120" height="120" fill={ENGRAVE_STEEL} />
          </g>
          <g mask={`url(#${engId})`} opacity={ghost ? GHOST_STEEL.opacity : 1}>
            <rect x="0" y="0" width="120" height="120" fill={ENGRAVE_STEEL} />
          </g>
        </>
      ) : (
        /* МЕТАЛЛ ступени по маске-силуэту + светотень чеканки.
           OVERLAY (не multiply!): рельеф гривы читается, но металл не
           темнеет — лев остаётся светлым на синем диске. */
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
            opacity="0.85"
            style={{ mixBlendMode: "overlay" }}
          />
        </g>
      )}
    </svg>
  );
};

export default LionSeal;
