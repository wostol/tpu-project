import lionStage0 from "../image/lion/lion-stage-0.png";
import lionStage1 from "../image/lion/lion-stage-1.png";
import lionStage2 from "../image/lion/lion-stage-2.png";
import lionStage3 from "../image/lion/lion-stage-3.png";
import lionStage4 from "../image/lion/lion-stage-4.png";
import lionStage5 from "../image/lion/lion-stage-5.png";

/*
 * LION_STAGES — «Путь сибирского льва»: один и тот же герб-бейдж клуба
 * (из lionsib.svg) на шести стадиях взросления. Львёнок растёт вместе
 * с lifetimePoints: newborn → непоседа → подросток (первая грива) →
 * молодой лев → взрослый лев → Сибирский лев (оригинальный герб клуба,
 * текст с внешнего кольца снят, чтобы вся серия была одинаково чистой).
 *
 * Используется в двух местах с разными задачами:
 *   - hero: центр кольца-прогресса показывает ТЕКУЩУЮ стадию — «кем
 *     ты стал сейчас» (масштаб таба не важен, важна личина);
 *   - лестница LevelLadder: узел ступени i показывает стадию этой
 *     ступени — весь путь от львёнка до льва виден сразу.
 *
 * Одна серия на оба применения — визуальный язык не расщепляется.
 */

/* Порядок стадий: от новорождённого львёнка к Сибирскому льву. */
export const LION_STAGES = [
  lionStage0,
  lionStage1,
  lionStage2,
  lionStage3,
  lionStage4,
  lionStage5,
];

/* Стадия для ступени index из total ступеней (0-based, слева направо). */
export const lionStageForIndex = (index, total) => {
  const n = LION_STAGES.length;
  const t = Math.max(1, Number(total) || 1);
  const i = Math.min(t - 1, Math.max(0, Number(index) || 0));
  /* единственная ступень = вершина программы → взрослый лев */
  const ratio = t <= 1 ? 1 : i / (t - 1);
  return LION_STAGES[Math.min(n - 1, Math.round(ratio * (n - 1)))];
};

/* Стадия текущего уровня героя: index ищем в отсортированном справочнике. */
export const lionStageForLevel = (currentLevel, allLevels) => {
  const levels = (Array.isArray(allLevels) ? allLevels : [])
    .filter((l) => Number.isFinite(Number(l?.minPoints)))
    .sort((a, b) => Number(a.minPoints) - Number(b.minPoints));
  if (levels.length === 0) return LION_STAGES[0];
  const idx = currentLevel
    ? levels.findIndex((l) => l.id === currentLevel.id)
    : -1;
  /* нет текущего уровня — новичок: новорождённый львёнок */
  return lionStageForIndex(idx >= 0 ? idx : 0, levels.length);
};
