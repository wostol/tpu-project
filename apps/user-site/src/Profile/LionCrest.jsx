import React, { useId } from "react";

/*
 * LionCrest — ГЕРБОВЫЙ ЛЕВ: один плоский вектор на весь личный кабинет
 * (кольцо в hero, узлы-«печати» лестницы «Путь сибирского льва», печати
 * уровней в коллекции трофеев). Заменил 3D-медали и стоковые PNG:
 * плоская геометрия — грива из 8 эллипсов + голова + уши + морда.
 *
 * Параметризация (цвет — из справочника Level.color, B-023):
 *   color    — цвет уровня/достижения (заливка и обводка);
 *   progress — «маска роста» 0…1: лев «наливается» цветом снизу вверх
 *              по мере роста lifetimePoints (в hero — синхронно с кольцом);
 *   outline  — контурный лев (непройденные ступени, эхо-водяной знак);
 *   seal     — круглая тарелка-печать позади льва (лестница, трофеи);
 *   sealDashed — пунктирный обод печати (заблокированная ступень).
 *
 * Подложка-«призрак» всегда чуть видна — остаток пути читается как
 * расстояние, а не как ошибка. Не иконка — inline-SVG, aria-hidden:
 * смысл всегда дублируется текстом рядом (скринридеры, дальтоники).
 */

const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));

/* Геометрия льва — одна на все применения (viewBox 240×240). */
const LionShapes = () => (
  <>
    {Array.from({ length: 8 }).map((_, i) => {
      const angle = (i * 45 * Math.PI) / 180;
      const cx = 120 + Math.cos(angle) * 72;
      const cy = 120 + Math.sin(angle) * 72;
      return (
        <ellipse
          key={i}
          cx={cx}
          cy={cy}
          rx="20"
          ry="44"
          transform={`rotate(${i * 45} ${cx} ${cy})`}
        />
      );
    })}
    <circle cx="120" cy="120" r="52" />
    <circle cx="92" cy="90" r="14" />
    <circle cx="148" cy="90" r="14" />
    <ellipse cx="120" cy="150" rx="22" ry="16" />
  </>
);

const LionCrest = ({
  color = "#003465",
  size = 120,
  progress = 1,
  outline = false,
  seal = false,
  sealDashed = false,
  className,
}) => {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const growId = `lion-grow-${uid}`;
  const p = clamp01(progress);
  const clipH = 240 * p;

  return (
    <svg
      viewBox="0 0 240 240"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <clipPath id={growId}>
          {p >= 1 ? (
            <rect x="0" y="0" width="240" height="240" />
          ) : (
            <rect x="0" y={240 - clipH} width="240" height={clipH} />
          )}
        </clipPath>
      </defs>

      {/* круглая тарелка-печать */}
      {seal && (
        <circle
          cx="120"
          cy="120"
          r="112"
          fill={outline ? "none" : color}
          fillOpacity={outline ? 0 : 0.13}
          stroke={color}
          strokeOpacity={outline ? 0.55 : 0.45}
          strokeWidth="3"
          strokeDasharray={sealDashed ? "7 9" : undefined}
        />
      )}

      {/* подложка-призрак: остаток пути */}
      <g
        fill={outline ? "none" : color}
        fillOpacity={outline ? undefined : 0.16}
        stroke={outline ? color : "none"}
        strokeOpacity={outline ? 0.55 : undefined}
        strokeWidth={outline ? 4 : undefined}
      >
        <LionShapes />
      </g>

      {/* «рост»: залитый цветом слой, обрезаемый по progress */}
      {!outline && (
        <g fill={color} clipPath={`url(#${growId})`}>
          <LionShapes />
        </g>
      )}
    </svg>
  );
};

export default LionCrest;
