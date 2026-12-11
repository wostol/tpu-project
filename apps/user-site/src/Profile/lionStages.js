/*
 * LION_STAGE_STATES — «Путь сибирского льва»: один и тот же лев
 * (одна параметрическая семья lionGeometry.js) в шести возрастах.
 *
 * Ключи состояний стабильны (используются LionSeal и всеми тремя
 * поверхностями: hero, лестница, коллекция). Семантика возрастов:
 *
 *   0 outline — ЛЬВЁНОК: сидит, без гривы, уши на макушке, хохолок,
 *               хвост колечком; рисуется контуром цвета ступени;
 *   1 flat    — ПОДРОСТОК: короткая грива-ободок, узкая грудь;
 *   2 duotone — МОЛОДОЙ: средняя грива, грудь шире, появились усы;
 *   3 full    — ВЗРОСЛЫЙ: полная грива, РЫЧИТ (открытая пасть),
 *               широкая стойка;
 *   4 ice     — СТОЙКИЙ: полная грива + корона, прямая пасть;
 *   5 crown   — ГЕРБОВЫЙ: полная грива + большая корона + звезда
 *               на груди (Сибирский лев).
 *
 * Используется в трёх местах с разными задачами:
 *   - hero: центр кольца показывает ТЕКУЩИЙ возраст (кем стал);
 *   - лестница LevelLadder: узел ступени i — возраст этой ступени,
 *     весь путь от львёнка до коронованного виден сразу;
 *   - коллекция трофеев: уровневые ачивки — свой возраст ступени.
 *
 * Одна семья на все применения — визуальный язык не расщепляется.
 */

/* Порядок состояний: от львёнка-новичка к гербовому Сибирскому льву. */
export const LION_STAGE_STATES = [
  "outline",
  "flat",
  "duotone",
  "full",
  "ice",
  "crown",
];

/* Состояние для ступени index из total ступеней (0-based, по порогу). */
export const lionStageForIndex = (index, total) => {
  const n = LION_STAGE_STATES.length;
  const t = Math.max(1, Number(total) || 1);
  /* единственная ступень в справочнике = взрослый лев (полная грива) */
  if (t <= 1) return LION_STAGE_STATES[3];
  const i = Math.min(t - 1, Math.max(0, Number(index) || 0));
  const ratio = i / (t - 1);
  return LION_STAGE_STATES[
    Math.min(n - 1, Math.max(0, Math.round(ratio * (n - 1))))
  ];
};

/* Состояние текущего уровня героя: index ищем в справочнике уровней. */
export const lionStageForLevel = (currentLevel, allLevels) => {
  const levels = (Array.isArray(allLevels) ? allLevels : [])
    .filter((l) => Number.isFinite(Number(l?.minPoints)))
    .sort((a, b) => Number(a.minPoints) - Number(b.minPoints));
  if (levels.length === 0) return LION_STAGE_STATES[0];
  const idx = currentLevel
    ? levels.findIndex((l) => l.id === currentLevel.id)
    : -1;
  /* нет текущего уровня — новичок: львёнок */
  return lionStageForIndex(idx >= 0 ? idx : 0, levels.length);
};
