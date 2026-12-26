// Справочные ТЕКСТЫ правил программы: подписи кодов матрицы, ролевые
// надбавки и регламент зачёта по физическому воспитанию.
//
// Slop-аудит (эвристика «дублирующий источник истины»): здесь жили
// LEVELS_FALLBACK (зеркало справочника уровней) и POINTS_MATRIX (матрица
// начислений) — фронтовые копии данных из БД, которые уже разошлись с
// сидом (в матрице отсутствовал масштаб inst, подписи не совпадали).
//
// Оба удалены и НЕ возвращаются:
//   - уровни читаются из GET /levels (ошибка = честная заглушка);
//   - матрица начислений — из публичного GET /levels/scoring-rules
//     (зеркало admin/scoring-rules; админ-CRUD меняет её сразу везде);
//   - normalizeLevels / normalizeScoringRules — нормализаторы ответов.
//
// Ниже — ТОЛЬКО то, у чего нет справочника в БД: подписи кодов tier/result
// (в ScoringRule хранятся коды, не человекочитаемые имена), ролевые
// надбавки (константы домена ScoringService) и регламент физ-ры.

/** Порядок и подписи масштабов события (ScoringRule.tier). */
export const TIER_ORDER = ["dorm", "inst", "univ", "top"];

export const TIER_LABELS = {
  dorm: {
    label: "Общежитие",
    hint: "Клубные тренировки и события общежитий",
  },
  inst: {
    label: "Институт",
    hint: "Турниры между кафедрами и институтами",
  },
  univ: {
    label: "Университет",
    hint: "Общеуниверситетские старты и кубки",
  },
  top: {
    label: "Топовое",
    hint: "Городские, региональные и топовые события сезона",
  },
};

/** Порядок и подписи результатов (ScoringRule.result). */
export const RESULT_ORDER = ["participation", "prize", "winner"];

export const RESULT_LABELS = {
  participation: {
    label: "Участие",
    hint: "Отмеченное присутствие на событии",
  },
  prize: { label: "Призёр", hint: "Призовое место по протоколу" },
  winner: { label: "Победитель", hint: "Первое место по протоколу" },
};

/** Ролевые надбавки — зеркала констант ScoringService (backend).
 *  Суммируются с базовыми баллами за событие. */
export const EXTRA_BONUSES = [
  {
    key: "captain",
    title: "Капитан команды",
    points: 30,
    hint: "За каждое событие, где вы заявлены капитаном",
  },
  {
    key: "nomination",
    title: "Номинация",
    points: 70,
    hint: "MVP, лучший бомбардир, «открытие турнира» и другие индивидуальные номинации",
  },
  {
    key: "team",
    title: "Сборная ТПУ",
    points: 100,
    hint: "Разовый бонус за вхождение в состав сборной университета",
  },
];

/** Зачёт по физическому воспитанию — только факты, не зависящие от
 *  матрицы начислений.
 *
 *  Аудит 24.12: список countable со ссылками «п. 1, п. 4–7» указывал на
 *  внешнее положение о зачёте, которого нет ни у клуба, ни у студентов
 *  (СТО ТПУ 2.5.01-2011 — стандарт оформления ВКР/курсовых, не о физ-ре).
 *  Плюс он расходился с фактическим поведением системы:
 *    - «п. 1 Посещение в качестве зрителя» — фан-регистрация не получает
 *      отметку присутствия (EventAggregate: «…доступна только участникам»)
 *      и не начисляет баллов вовсе — обещание, которое сайт не выполнит;
 *    - «п. 4 Отдельные мероприятия уровня „Университет“» — по seed и
 *      ScoringService зачитываются только призовые места университетского
 *      масштаба, участие — нет;
 *    - «округление до 0,5 балла» — код округляет бонус каждого события
 *      до целого (PhysEdBonusHandler: Math.round), утверждение было ложным.
 *
 *  Что засчитывается — теперь СОБИРАЕТСЯ на странице из живой матрицы
 *  (appliesToPhysEd) и ролевых надбавок, а не хранится вторым текстом.
 *  Здесь — только честные отрицания и правило фиксации процента. */
export const PE_RULES = {
  excluded:
    "Посещение событий в качестве зрителя (болельщика) баллов не приносит и в зачёт не идёт: отметка присутствия ставится только участникам.",
  fixation:
    "Процент бонуса равен проценту вашего уровня на момент начисления и фиксируется: при повышении уровня прошлые начисления не пересчитываются.",
};

/** Приводим ответ GET /levels к единому виду (LevelResponseDto, camelCase).
 *  Фолбэк-значений нет: пустой/ошибочный ответ остаётся пустым. */
export const normalizeLevels = (data) =>
  (Array.isArray(data) ? data : [])
    .map((raw, index) => ({
      id: raw?.id ?? index + 1,
      name: raw?.name || `Уровень ${index + 1}`,
      minPoints: Number(raw?.minPoints ?? 0),
      bonusPercent: Number(raw?.bonusPercent ?? 0),
      color: raw?.color || "#003466",
      description: raw?.description ?? "",
      prize: raw?.prize || "",
      code: raw?.code ?? null,
    }))
    .sort((a, b) => a.minPoints - b.minPoints);

/** Достаём массив правил из ответа: принимаем и голый массив, и обёртку. */
const pickArray = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.rules)) return data.rules;
  if (Array.isArray(data?.data)) return data.data;
  return [];
};

/** Нормализатор GET /levels/scoring-rules → матрица для UI.
 *  Строки — масштабы (tier), столбцы — результаты (result).
 *  Отсутствующая пара остаётся null («правило не задано»), а не нулём:
 *  ноль — это тоже значение, подменять им отсутствие нельзя.
 *  Неизвестные коды не выдумываются: показываются как есть, в конец. */
export const normalizeScoringRules = (data) => {
  const list = pickArray(data);
  const cells = new Map();
  const tiers = new Set();
  const results = new Set();

  list.forEach((raw) => {
    const tier = String(raw?.tier ?? raw?.eventType ?? "").trim();
    const result = String(raw?.result ?? "").trim();
    if (!tier || !result) return;
    const points = Number(raw?.basePoints ?? raw?.points);
    if (!Number.isFinite(points)) return;
    tiers.add(tier);
    results.add(result);
    cells.set(`${tier}|${result}`, {
      points,
      appliesToPhysEd: Boolean(raw?.appliesToPhysEd),
    });
  });

  const orderCodes = (set, order) => {
    const known = order.filter((code) => set.has(code));
    const unknown = [...set].filter((code) => !order.includes(code)).sort();
    return [...known, ...unknown];
  };

  const rowCodes = orderCodes(tiers, TIER_ORDER);
  const colCodes = orderCodes(results, RESULT_ORDER);

  const columns = colCodes.map((code) => ({
    key: code,
    label: RESULT_LABELS[code]?.label ?? code,
    hint: RESULT_LABELS[code]?.hint ?? "",
  }));

  const rows = rowCodes.map((tier) => {
    const meta = TIER_LABELS[tier];
    const cellsRow = colCodes.map(
      (result) => cells.get(`${tier}|${result}`) ?? null,
    );
    return {
      key: tier,
      label: meta?.label ?? tier,
      hint: meta?.hint ?? "",
      cells: cellsRow,
      values: cellsRow.map((cell) => (cell ? cell.points : null)),
    };
  });

  return { rows, columns, total: cells.size };
};
