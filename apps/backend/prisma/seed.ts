import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcrypt";

const prisma = new PrismaClient();

/**
 * ПОЛНЫЙ СИД — все данные приложения «Сибирские львы».
 *
 * Покрывает ВСЕ модели Prisma-схемы:
 *   EventType, Role, OrderStatus, ScoringRule, Level,
 *   ShopCategory, ShopItem, ShopItemVariant, Size, Color, User, Event,
 *   EventRegistration, Team, TeamMember, Order, OrderItem, PointsHistory,
 *   Notification, LevelHistory, AwardedPrize, AuditLog, Sport, Season,
 *   PickupPoint.
 *
 * Этапы 1–3 плана (DATABASE-FINAL-PLAN, ред. 3):
 *   + сиды справочников Sport (дефолтные составы команд), Size (S–XXL +
 *     «без размера»), Color (black/white/gray/red/blue), Season (два сезона,
 *     лето в весеннем), PickupPoint (г. Томск: ул. Савиных 5 (ФСЦ ТПУ) /
 *     ул. Карпова 4, 2-й этаж («Сибирские львы») — «открытый вопрос 1» закрыт);
 *   + события создаются сразу с sportId (category больше нет);
 *   + товары с вариантами: склад на варианте, у худи/футболки — размеры
 *     S–XXL, у футболки — цвета (размер × цвет: чёрный/белый), у
 *     остальных — вариант «без размера»;
 *   + строки заказов несут variantId и снапшот sizeLabel.
 *
 * Этапы 4–7 плана (этот пакет):
 *   + повторный вход (D6): у Ольги отмена и ПОВТОРНАЯ регистрация на кубок,
 *     у Анны — заявка после отклонения, у Алексея — выход из команды (left);
 *   + заказы: точка выдачи + снапшот адреса, сквозной номер TPU-2026-…,
 *     напоминание (pickupReminder*, D19) и полный таймлайн OrderStatusHistory;
 *   + достижения: сезонные выдачи — FK на Season (исторические сезоны
 *     сидируются) и снапшот порога awardedTarget (D14);
 *   + уведомления: диплинки (linkType/linkId), readAt у прочитанных;
 *   + новости: три поста (закреплённый, обычный и черновик).
 *
 * Даты мероприятий — ОТНОСИТЕЛЬНО текущего момента (未来/прошедшие),
 * чтобы «Будущие»/«Прошедшие» вкладки афиши всегда были живыми.
 *
 * DEV-LOGIN (страница /dev-login, POST /api/auth/test-login):
 *   user@tpu.ru     / user123      — участник, 680 баллов, Серебряный лев
 *   captain@tpu.ru  / captain123   — капитан команды, 2750 баллов, Золотой лев
 *   fan@tpu.ru      / fan123       — болельщик, 40 баллов
 *   admin@tpu.ru    / пароль из ADMIN_SEED_PASSWORD (dev-дефолт admin123) — администратор.
 *   Тестовый вход работает только при AUTH_TEST_LOGIN_ENABLED="true" (В1 аудита).
 *   pf@tpu.ru       / pf123        — кафедра ФФК (экспорт бонусов)
 *   member123       — Алексей/Ольга (участники команды)
 *   pending123      — Игорь/Анна (заявки в команду)
 *
 * Запуск: npm --workspace apps/backend run prisma:seed
 */

/* ─── Утилиты дат (сид независим от даты запуска) ───────────────────────── */

const daysFromNow = (days: number, hour = 18, minute = 0): Date => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, minute, 0, 0);
  return d;
};

/* ─── Справочники ─────────────────────────────────────────────────────────── */

// Вопрос 5 аудита: ЖЦ заказа — 5 статусов (выдача «из рук в руки»):
// pending → preparing → ready → completed; нетерминальные → cancelled.
// Убраны processing / picked_up / refunded — при личной передаче они
// не несут отдельного пользовательского смысла.
const ORDER_STATUSES = [
  { code: "pending", name: "Оформлен", sortOrder: 1 },
  { code: "preparing", name: "Готовится", sortOrder: 2 },
  { code: "ready", name: "Готов к выдаче", sortOrder: 3 },
  { code: "completed", name: "Получен", sortOrder: 4 },
  { code: "cancelled", name: "Отменён", sortOrder: 5 },
];

/**
 * B-017: матрица начисления ТЗ табл. 19 + флаги физ-ры по справочнику
 * LR7 [C.03.01.01] «Типы мероприятий»:
 *   dorm — «Нет», inst — «Нет», univ — «Частично» (призовые места),
 *   top — «Да» (все результаты).
 * Ролевые бонусы (капитан +30 / номинация +70 / сборная +100)
 * зачитываются в физ-ру независимо от масштаба — см. ScoringService.
 */
const SCORING_RULES = [
  {
    tier: "dorm",
    result: "participation",
    basePoints: 20,
    appliesToPhysEd: false,
  },
  { tier: "dorm", result: "prize", basePoints: 30, appliesToPhysEd: false },
  { tier: "dorm", result: "winner", basePoints: 40, appliesToPhysEd: false },
  {
    tier: "inst",
    result: "participation",
    basePoints: 30,
    appliesToPhysEd: false,
  },
  { tier: "inst", result: "prize", basePoints: 40, appliesToPhysEd: false },
  { tier: "inst", result: "winner", basePoints: 50, appliesToPhysEd: false },
  {
    tier: "univ",
    result: "participation",
    basePoints: 45,
    appliesToPhysEd: false,
  },
  // univ — «Частично»: зачёт физ-ре дают призовые места.
  { tier: "univ", result: "prize", basePoints: 65, appliesToPhysEd: true },
  { tier: "univ", result: "winner", basePoints: 90, appliesToPhysEd: true },
  {
    tier: "top",
    result: "participation",
    basePoints: 90,
    appliesToPhysEd: true,
  },
  { tier: "top", result: "prize", basePoints: 130, appliesToPhysEd: true },
  { tier: "top", result: "winner", basePoints: 170, appliesToPhysEd: true },
];

/** B-023: шесть уровней программы (Таблица уровней ТЗ). */
const LEVELS_SEED = [
  {
    id: 1,
    name: "Регистрация в клубе",
    code: "registration",
    minPoints: 0,
    bonusPercent: 2,
    color: "#5aa05a",
    description:
      "2% баллов с мероприятий дублируются в баллы по физической культуре (касается только п. 1, некоторых мероприятий п. 4, мероприятий п. 5–7)",
    prize: null,
  },
  {
    id: 2,
    name: "Бронзовый лев",
    code: "bronze",
    minPoints: 500,
    bonusPercent: 7,
    color: "#cd7f32",
    description:
      "7% баллов с мероприятий дублируются в баллы по физической культуре (касается только п. 1, некоторых мероприятий п. 4, мероприятий п. 5–7)",
    prize: "Ручка",
  },
  {
    id: 3,
    name: "Серебряный лев",
    code: "silver",
    minPoints: 1200,
    bonusPercent: 10,
    color: "#9ea7b3",
    description:
      "10% баллов с мероприятий дублируются в баллы по физической культуре (касается только п. 1, некоторых мероприятий п. 4, мероприятий п. 5–7)",
    prize: "Блокнот",
  },
  {
    id: 4,
    name: "Золотой лев",
    code: "gold",
    minPoints: 2500,
    bonusPercent: 15,
    color: "#d4a017",
    description:
      "15% баллов с мероприятий дублируются в баллы по физической культуре (касается только п. 1, некоторых мероприятий п. 4, мероприятий п. 5–7)",
    prize: "Сумка для обуви / Бутылка / Кепка",
  },
  {
    id: 5,
    name: "Платиновый лев",
    code: "platinum",
    minPoints: 3500,
    bonusPercent: 17,
    color: "#7fa8c9",
    description:
      "17% баллов дублируются в физ-ру (п. 1, 4, 5–7) · скидка 10% на услуги физкультурно-оздоровительного центра (бассейн, тренажёрный зал)",
    prize: "Футболка",
  },
  {
    id: 6,
    name: "Сибирский лев",
    code: "siberian",
    minPoints: 5000,
    bonusPercent: 20,
    color: "#003466",
    description:
      "20% баллов с мероприятий дублируются в баллы по физической культуре (касается только п. 1, некоторых мероприятий п. 4, мероприятий п. 5–7)",
    prize: "Толстовка",
  },
];

/** B-031: категории достижений (справочник, по образцу EventType/Role). */
const ACHIEVEMENT_CATEGORIES = [
  { code: "level", name: "Уровни программы", sortOrder: 1 },
  { code: "study", name: "Учёба и наука", sortOrder: 2 },
  { code: "activity", name: "Активность", sortOrder: 3 },
];

/**
 * B-031 → полка трофеев: справочник достижений (спорт, без учёбы).
 *
 * Спека полки: ачивка = ПРЕДМЕТ на полке — форма (form: cup/medal/badge/
 * plaque, «высота = вес заслуги»), табличка (title + tagline + дата),
 * цвет категории. Пожизненные (milestone) контуры живут только пока не
 * получены; сезонные (seasonal) сгорают с концом семестра.
 *
 * В КАТАЛОГЕ НЕТ:
 *   • рубежных ачивок званий (level_bronze…) — кубок звания на полке =
 *     проекция LevelHistory/AwardedPrize, иначе звание стояло бы дважды;
 *   • учебных (STUDY_EVENTS_ATTENDED) — учёба вне зала славы; правило
 *     остаётся в домене, но не сидируется (B-007: без фейковых сущностей).
 * «Клуб открыт» — founding-грамота: REACHED_LEVEL 0, выдаётся новичку
 * автоматически при первой синхронизации.
 */
const ACHIEVEMENTS_SEED: Array<{
  code: string;
  title: string;
  description: string;
  category: "activity";
  icon: string;
  color: string;
  sortOrder: number;
  rule: string;
  ruleParam: number;
  form: "cup" | "medal" | "badge" | "plaque";
  tagline: string;
  seasonal: boolean;
}> = [
  // ── Пожизненные (milestone): контур живёт, пока не получена. ──────────
  {
    code: "club_open",
    title: "Клуб открыт",
    description:
      "Регистрация в программе «Сибирские Львы» — полка начинается с этой грамоты.",
    category: "activity",
    icon: "Flag",
    color: "#003465",
    sortOrder: 1,
    rule: "REACHED_LEVEL",
    ruleParam: 0,
    form: "plaque",
    tagline: "Полка началась в день регистрации",
    seasonal: false,
  },
  {
    code: "activity_first_finish",
    title: "Первый финиш",
    description: "Финишируй в любом старте клуба — с этого начинается полка.",
    category: "activity",
    icon: "Flag",
    color: "#c07a00",
    sortOrder: 2,
    rule: "ATTENDED_EVENTS",
    ruleParam: 1,
    form: "badge",
    tagline: "Первый старт в карьере",
    seasonal: false,
  },
  {
    code: "activity_first_podium",
    title: "Первый подиум",
    description:
      "Попади в тройку призёров любого турнира — первое призовое место.",
    category: "activity",
    icon: "Medal",
    color: "#c07a00",
    sortOrder: 3,
    rule: "PODIUM_COUNT",
    ruleParam: 1,
    form: "medal",
    tagline: "Первое призовое место",
    seasonal: false,
  },
  {
    code: "activity_first_win",
    title: "Первая победа",
    description: "Финишируй первым в любом турнире клуба.",
    category: "activity",
    icon: "Trophy",
    color: "#d4a017",
    sortOrder: 4,
    rule: "WINNER_COUNT",
    ruleParam: 1,
    form: "medal",
    tagline: "Первая победа в карьере",
    seasonal: false,
  },
  {
    code: "activity_starts_20",
    title: "Двадцать стартов",
    description:
      "Двадцать финишированных стартов за всё время — железная регулярность.",
    category: "activity",
    icon: "Calendar",
    color: "#c07a00",
    sortOrder: 5,
    rule: "ATTENDED_EVENTS",
    ruleParam: 20,
    form: "badge",
    tagline: "Серия: двадцать стартов",
    seasonal: false,
  },
  {
    code: "activity_starts_50",
    title: "Полсотни стартов",
    description:
      "Пятьдесят финишированных стартов за всё время — ветеран полки.",
    category: "activity",
    icon: "Calendar",
    color: "#c07a00",
    sortOrder: 6,
    rule: "ATTENDED_EVENTS",
    ruleParam: 50,
    form: "badge",
    tagline: "Серия: пятьдесят стартов",
    seasonal: false,
  },
  {
    code: "activity_wins_5",
    title: "Пять побед",
    description: "Пять первых мест в протоколах за всё время.",
    category: "activity",
    icon: "Medal",
    color: "#d4a017",
    sortOrder: 7,
    rule: "WINNER_COUNT",
    ruleParam: 5,
    form: "medal",
    tagline: "Пять первых мест",
    seasonal: false,
  },
  {
    code: "activity_wins_10",
    title: "Десять побед",
    description: "Десять первых мест за всё время — путь чемпиона клуба.",
    category: "activity",
    icon: "Trophy",
    color: "#d4a017",
    sortOrder: 8,
    rule: "WINNER_COUNT",
    ruleParam: 10,
    form: "medal",
    tagline: "Десять первых мест",
    seasonal: false,
  },
  {
    code: "activity_cup_major",
    title: "Кубок турнира",
    description:
      "Победи в топ-турнире клуба — межуниверситетском чемпионате или спартакиаде (масштаб «топовый»).",
    category: "activity",
    icon: "Trophy",
    color: "#003466",
    sortOrder: 9,
    rule: "TOP_WINNER_COUNT",
    ruleParam: 1,
    form: "cup",
    tagline: "Победа в топ-турнире",
    seasonal: false,
  },
  // ── Сезонные (§3.9 плана, D14): три штуки, объявляет админ до старта
  // сезона; выдача — с FK на Season и снапшотом порога awardedTarget.
  // Определения НЕ клонируются по сезонам: один ряд на полке за сезон. ──
  {
    code: "season_champion",
    title: "Чемпион сезона",
    description:
      "Победи хотя бы в одном старте текущего сезона — кубок чемпиона в твой ряд полки.",
    category: "activity",
    icon: "Trophy",
    color: "#003466",
    sortOrder: 10,
    rule: "SEASON_WINNER_COUNT",
    ruleParam: 1, // план §3.9: победы в сезоне, порог 1
    form: "cup",
    tagline: "Победа в сезоне",
    seasonal: true,
  },
  {
    code: "season_series",
    title: "Серия сезона",
    description:
      "Сделай шесть стартов за осенний сезон — значок сгорит с концом сезона. Весной порог 8: сезон длиннее на два месяца, порог правится ТОЛЬКО между сезонами.",
    category: "activity",
    icon: "Calendar",
    color: "#c07a00",
    sortOrder: 11,
    rule: "SEASON_ATTENDED",
    ruleParam: 6, // осень 6 / весна 8 — правка между сезонами (D14)
    form: "badge",
    tagline: "Шесть стартов за осень",
    seasonal: true,
  },
  {
    code: "season_contribution",
    title: "Вклад в клуб",
    description:
      "Вручается за вклад в жизнь клуба: волонтёрство, организация стартов, капитанство. Решение — за админом.",
    category: "activity",
    icon: "Medal",
    color: "#003466",
    sortOrder: 12,
    rule: "MANUAL",
    ruleParam: 0,
    form: "plaque",
    tagline: "За волонтёрство и капитанство",
    seasonal: true,
  },
];

async function main(): Promise<void> {
  // В2 (аудит): сид — данные разработки. В production запуск запрещён,
  // если явно не выставлен SEED_ALLOW_IN_PRODUCTION="true".
  if (
    process.env.NODE_ENV === "production" &&
    process.env.SEED_ALLOW_IN_PRODUCTION !== "true"
  ) {
    console.error(
      '❌ Отказ: прогон сида в production (NODE_ENV=production). Если это осознанно — выставьте SEED_ALLOW_IN_PRODUCTION="true".',
    );
    process.exit(1);
  }
  console.log("🌱 Полный сид всех данных «Сибирские львы»...");

  /* ─── 0. Очистка (в порядке FK) ──────────────────────────────────────── */
  await prisma.auditLog.deleteMany();
  await prisma.awardedPrize.deleteMany();
  await prisma.levelHistory.deleteMany();
  await prisma.notification.deleteMany();
  // Этап 7: новости (автор — SET NULL, чистим до пользователей).
  await prisma.newsPost.deleteMany();
  await prisma.pointsHistory.deleteMany();
  // Этап 5: таймлайн умирает вместе с заказом (CASCADE), чистим раньше FK.
  await prisma.orderStatusHistory.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.eventRegistration.deleteMany();
  await prisma.teamMember.deleteMany();
  await prisma.team.deleteMany();
  await prisma.event.deleteMany();
  await prisma.eventStatus.deleteMany();
  // Этап 3: сначала варианты (FK на товар, размер и цвет), затем товары.
  await prisma.shopItemVariant.deleteMany();
  await prisma.shopItem.deleteMany();
  await prisma.shopCategory.deleteMany();
  // Этап 1: справочники этапов 1–3 (+ Р1: цвета — после вариантов, FK).
  await prisma.size.deleteMany();
  await prisma.color.deleteMany();
  await prisma.sport.deleteMany();
  // Этап 6: выдачи ачивок раньше сезонов — seasonId FK (RESTRICT).
  // B-031: витрина достижений (выдачи → ачивки → категории).
  await prisma.userAchievement.deleteMany();
  await prisma.achievement.deleteMany();
  await prisma.achievementCategory.deleteMany();
  await prisma.season.deleteMany();
  await prisma.pickupPoint.deleteMany();
  await prisma.user.deleteMany();
  await prisma.level.deleteMany();
  await prisma.scoringRule.deleteMany();
  await prisma.orderStatus.deleteMany();
  await prisma.eventType.deleteMany();
  await prisma.role.deleteMany();

  /* ─── 1. Справочники ─────────────────────────────────────────────────── */
  await prisma.orderStatus.createMany({ data: ORDER_STATUSES });
  // Вопрос 5 аудита: 5 статусов (processing/picked_up/refunded упразднены).
  const st = {
    pending: await prisma.orderStatus.findUniqueOrThrow({
      where: { code: "pending" },
    }),
    preparing: await prisma.orderStatus.findUniqueOrThrow({
      where: { code: "preparing" },
    }),
    ready: await prisma.orderStatus.findUniqueOrThrow({
      where: { code: "ready" },
    }),
    completed: await prisma.orderStatus.findUniqueOrThrow({
      where: { code: "completed" },
    }),
    cancelled: await prisma.orderStatus.findUniqueOrThrow({
      where: { code: "cancelled" },
    }),
  };

  await prisma.scoringRule.createMany({ data: SCORING_RULES });

  await prisma.eventType.createMany({
    data: [
      { code: "sport", name: "Спортивное мероприятие" },
      { code: "culture", name: "Культурное мероприятие" },
      { code: "volunteering", name: "Волонтёрство" },
      // B-031: учебно-научная активность (олимпиады, конференции) —
      // по этим мероприятиям считаются ачивки за учёбу.
      { code: "study", name: "Учебно-научное мероприятие" },
    ],
  });
  await prisma.role.createMany({
    data: [
      {
        code: "USER",
        name: "Участник",
        description: "Студент — участник/болельщик",
      },
      {
        code: "ADMIN",
        name: "Администратор",
        description: "Управление справочниками и отметками",
      },
      {
        code: "PF",
        name: "Преподаватель ФФК",
        description: "Доступ к экспорту бонусов физ-ры (B-022)",
      },
    ],
  });
  // 3НФ: справочник статусов мероприятия (по образцу OrderStatus, B-020).
  await prisma.eventStatus.createMany({
    data: [
      { code: "draft", name: "Черновик", sortOrder: 1 },
      { code: "published", name: "Опубликовано", sortOrder: 2 },
      { code: "completed", name: "Завершено", sortOrder: 3 },
      { code: "cancelled", name: "Отменено", sortOrder: 4 },
    ],
  });

  // ─── Этап 1: справочники Sport / Size / Season / PickupPoint ───────────
  // D21: дефолтный состав команды живёт здесь (событие только переопределяет).
  // Волейбол — 6 на площадке + запасной (7); если по факту 7 на площадке —
  // правится одной строкой через CRUD (открытый вопрос 5 плана).
  // table_tennis добавлен сверх §3.11: в сиде есть турнир по настольному
  // теннису — без строки справочника он остался бы без вида спорта.
  const SPORTS_SEED = [
    {
      code: "volleyball",
      name: "Волейбол",
      isTeam: true,
      teamMinSize: 6,
      teamMaxSize: 7,
      icon: "Volleyball",
      color: "#4a6cf0",
      sortOrder: 1,
    },
    {
      code: "football",
      name: "Футбол",
      isTeam: true,
      teamMinSize: 11,
      teamMaxSize: 11,
      icon: "Goal",
      color: "#2fa860",
      sortOrder: 2,
    },
    {
      code: "football_3x3",
      name: "Футбол 3×3",
      isTeam: true,
      teamMinSize: 3,
      teamMaxSize: 4,
      icon: "Goal",
      color: "#37b56b",
      sortOrder: 3,
    },
    {
      code: "basketball_5x5",
      name: "Баскетбол 5×5",
      isTeam: true,
      teamMinSize: 5,
      teamMaxSize: 7,
      icon: "CircleDot",
      color: "#e07a3f",
      sortOrder: 4,
    },
    {
      code: "basketball_3x3",
      name: "Баскетбол 3×3",
      isTeam: true,
      teamMinSize: 3,
      teamMaxSize: 4,
      icon: "CircleDot",
      color: "#f2994a",
      sortOrder: 5,
    },
    {
      code: "table_tennis",
      name: "Настольный теннис",
      isTeam: false,
      teamMinSize: null,
      teamMaxSize: null,
      icon: "Target",
      color: "#b458a7",
      sortOrder: 6,
    },
    {
      code: "ski",
      name: "Лыжи",
      isTeam: false,
      teamMinSize: null,
      teamMaxSize: null,
      icon: "Snowflake",
      color: "#5eb1e6",
      sortOrder: 7,
    },
    {
      code: "run",
      name: "Бег",
      isTeam: false,
      teamMinSize: null,
      teamMaxSize: null,
      icon: "Footprints",
      color: "#e63946",
      sortOrder: 8,
    },
    {
      code: "swimming",
      name: "Плавание",
      isTeam: false,
      teamMinSize: null,
      teamMaxSize: null,
      icon: "Waves",
      color: "#2a9d8f",
      sortOrder: 9,
    },
    {
      code: "ofp",
      name: "ОФП",
      isTeam: false,
      teamMinSize: null,
      teamMaxSize: null,
      icon: "Dumbbell",
      color: "#6b7280",
      sortOrder: 10,
    },
  ];
  await prisma.sport.createMany({ data: SPORTS_SEED });
  const sportIds = {
    volleyball: (
      await prisma.sport.findUniqueOrThrow({ where: { code: "volleyball" } })
    ).id,
    football: (
      await prisma.sport.findUniqueOrThrow({ where: { code: "football" } })
    ).id,
    basketball_3x3: (
      await prisma.sport.findUniqueOrThrow({
        where: { code: "basketball_3x3" },
      })
    ).id,
    table_tennis: (
      await prisma.sport.findUniqueOrThrow({ where: { code: "table_tennis" } })
    ).id,
    swimming: (
      await prisma.sport.findUniqueOrThrow({ where: { code: "swimming" } })
    ).id,
    ski: (await prisma.sport.findUniqueOrThrow({ where: { code: "ski" } })).id,
  };
  console.log(
    `  ✓ виды спорта: ${SPORTS_SEED.length} (командные с дефолтным составом + индивидуальные)`,
  );

  // D16: размерная сетка — буквенные коды, подпись только из справочника.
  const SIZES_SEED = [
    { code: "S", name: "S", kind: "apparel", sortOrder: 1 },
    { code: "M", name: "M", kind: "apparel", sortOrder: 2 },
    { code: "L", name: "L", kind: "apparel", sortOrder: 3 },
    { code: "XL", name: "XL", kind: "apparel", sortOrder: 4 },
    { code: "XXL", name: "XXL", kind: "apparel", sortOrder: 5 },
    { code: "none", name: "Без размера", kind: "none", sortOrder: 6 },
  ];
  await prisma.size.createMany({ data: SIZES_SEED });
  const sizeIdByCode: Record<string, number> = {};
  for (const s of SIZES_SEED) {
    sizeIdByCode[s.code] = (
      await prisma.size.findUniqueOrThrow({ where: { code: s.code } })
    ).id;
  }
  console.log(`  ✓ размеры: ${SIZES_SEED.length} (S–XXL + «без размера»)`);

  // Р1: справочник цветов (по образцу Size — D16): подпись и HEX — только
  // отсюда. Фронт рисует цветные чипсы из colorHex, подпись — colorName.
  const COLORS_SEED = [
    { code: "black", name: "Чёрный", hex: "#1F1F1F", sortOrder: 1 },
    { code: "white", name: "Белый", hex: "#F2F2EE", sortOrder: 2 },
    { code: "gray", name: "Серый", hex: "#8C8C8C", sortOrder: 3 },
    { code: "red", name: "Красный", hex: "#C0392B", sortOrder: 4 },
    { code: "blue", name: "Синий", hex: "#2C5F8A", sortOrder: 5 },
  ];
  await prisma.color.createMany({ data: COLORS_SEED });
  const colorIdByCode: Record<string, number> = {};
  for (const c of COLORS_SEED) {
    colorIdByCode[c.code] = (
      await prisma.color.findUniqueOrThrow({ where: { code: c.code } })
    ).id;
  }
  console.log(`  ✓ цвета: ${COLORS_SEED.length} (black/white/gray/red/blue)`);

  // D23: сезона два в год, лето входит в весенний; границы = границы
  // семестра (инвариант проверяется тестом «Season ↔ shared/semester.ts»).
  // Этап 6: сидируются и ИСТОРИЧЕСКИЕ сезоны — сезонные выдачи ачивок
  // ссылаются FK на Season, полка показывает ряды прошлых сезонов.
  const SEASONS_SEED = [
    {
      code: "autumn_2025",
      name: "Осенний сезон 2025/26",
      startsAt: new Date("2025-09-01T00:00:00.000Z"),
      endsAt: new Date("2026-02-01T00:00:00.000Z"),
      sortOrder: 1,
    },
    {
      code: "spring_2026",
      name: "Весенний сезон 2026 (включая лето)",
      startsAt: new Date("2026-02-01T00:00:00.000Z"),
      endsAt: new Date("2026-09-01T00:00:00.000Z"),
      sortOrder: 2,
    },
    {
      code: "autumn_2026",
      name: "Осенний сезон 2026/27",
      startsAt: new Date("2026-09-01T00:00:00.000Z"),
      endsAt: new Date("2027-02-01T00:00:00.000Z"),
      sortOrder: 3,
    },
    {
      code: "spring_2027",
      name: "Весенний сезон 2027 (включая лето)",
      startsAt: new Date("2027-02-01T00:00:00.000Z"),
      endsAt: new Date("2027-09-01T00:00:00.000Z"),
      sortOrder: 4,
    },
  ];
  await prisma.season.createMany({ data: SEASONS_SEED });
  const seasonIds = {
    autumn2025: (
      await prisma.season.findUniqueOrThrow({ where: { code: "autumn_2025" } })
    ).id,
    spring2026: (
      await prisma.season.findUniqueOrThrow({ where: { code: "spring_2026" } })
    ).id,
    autumn2026: (
      await prisma.season.findUniqueOrThrow({ where: { code: "autumn_2026" } })
    ).id,
  };
  console.log(
    `  ✓ сезоны: ${SEASONS_SEED.length} (история для полки + текущие; лето — в весеннем)`,
  );

  // D17: две точки выдачи в Томске («открытый вопрос 1» закрыт):
  // ул. Савиных 5 — ФСЦ ТПУ (бассейн с тренажёрным залом);
  // ул. Карпова 4, 2-й этаж — офис «Сибирских львов» (руководитель
  // Данил Казаков, +7 952 168-77-61, sib.lions70@gmail.com,
  // vk.ru/sib_lions). Часы работы — уточняются администратором через
  // CRUD (здесь — значения по умолчанию).
  const PICKUP_POINTS_SEED = [
    {
      name: "ФСЦ ТПУ — бассейн с тренажёрным залом",
      address: "г. Томск, ул. Савиных, 5",
      hours: "Открыто · закроется в 22:00",
      sortOrder: 1,
    },
    {
      name: "«Сибирские львы», ул. Карпова, 4 (2-й этаж)",
      address: "г. Томск, ул. Карпова, 4 (2-й этаж)",
      hours: "ежедневно 08:00–22:00 (рекомендуется звонить заранее)",
      contact: "+7 952 168-77-61 · sib.lions70@gmail.com · vk.ru/sib_lions",
      responsible: "Данил Казаков",
      sortOrder: 2,
    },
  ];
  await prisma.pickupPoint.createMany({ data: PICKUP_POINTS_SEED });
  // Этап 5: заказы сеются с точкой выдачи и снапшотом адреса (D17).
  const pickupPoint1 = await prisma.pickupPoint.findFirstOrThrow({
    orderBy: { sortOrder: "asc" },
  });
  console.log(
    "  ✓ точки выдачи: 2 (г. Томск: ул. Савиных, 5 и ул. Карпова, 4)",
  );

  await prisma.level.createMany({ data: LEVELS_SEED });

  // 3НФ: соответствия код → id для FK-ссылок
  // (User.roleId, Event.eventTypeId, Event.statusId).
  const roleIds = {
    USER: (await prisma.role.findUniqueOrThrow({ where: { code: "USER" } })).id,
    ADMIN: (await prisma.role.findUniqueOrThrow({ where: { code: "ADMIN" } }))
      .id,
    PF: (await prisma.role.findUniqueOrThrow({ where: { code: "PF" } })).id,
  };
  const eventTypeIds = {
    sport: (
      await prisma.eventType.findUniqueOrThrow({ where: { code: "sport" } })
    ).id,
    culture: (
      await prisma.eventType.findUniqueOrThrow({ where: { code: "culture" } })
    ).id,
    volunteering: (
      await prisma.eventType.findUniqueOrThrow({
        where: { code: "volunteering" },
      })
    ).id,
    study: (
      await prisma.eventType.findUniqueOrThrow({ where: { code: "study" } })
    ).id,
  };
  const statusIds = {
    draft: (
      await prisma.eventStatus.findUniqueOrThrow({ where: { code: "draft" } })
    ).id,
    published: (
      await prisma.eventStatus.findUniqueOrThrow({
        where: { code: "published" },
      })
    ).id,
    completed: (
      await prisma.eventStatus.findUniqueOrThrow({
        where: { code: "completed" },
      })
    ).id,
    cancelled: (
      await prisma.eventStatus.findUniqueOrThrow({
        where: { code: "cancelled" },
      })
    ).id,
  };

  // B-031: справочник достижений — категории, затем ачивки (FK на категорию).
  await prisma.achievementCategory.createMany({ data: ACHIEVEMENT_CATEGORIES });
  const achievementCategoryIds = {
    level: (
      await prisma.achievementCategory.findUniqueOrThrow({
        where: { code: "level" },
      })
    ).id,
    study: (
      await prisma.achievementCategory.findUniqueOrThrow({
        where: { code: "study" },
      })
    ).id,
    activity: (
      await prisma.achievementCategory.findUniqueOrThrow({
        where: { code: "activity" },
      })
    ).id,
  };
  await prisma.achievement.createMany({
    // form/tagline/seasonal — витринные поля полки трофеев (Э6/К5),
    // в схеме Achievement ЕСТЬ (колонки создаёт корректирующая
    // миграция 20261213120000 — в цепочке tpu-project их не было).
    data: ACHIEVEMENTS_SEED.map(({ category, ...rest }) => ({
      ...rest,
      categoryId: achievementCategoryIds[category],
    })),
  });
  console.log(
    `  ✓ справочники: статусов ${ORDER_STATUSES.length}, правил ${SCORING_RULES.length}, уровней ${LEVELS_SEED.length}, ачивок ${ACHIEVEMENTS_SEED.length}`,
  );

  /* ─── 2. Категории и товары магазина (B-021) ─────────────────────────── */
  const merch = await prisma.shopCategory.create({ data: { name: "merch" } });
  const foc = await prisma.shopCategory.create({
    data: { name: "foc_services" },
  });
  const accessories = await prisma.shopCategory.create({
    data: { name: "accessories" },
  });

  // Каталог по новому дизайну: 8 товаров — Мерч (2: худи + футболка),
  // Услуги ФОЦ (2), Аксессуары (4: кепка, кружка, бутылка, полотенце).
  // Цены соответствуют присланному дизайну (футболка 1100 ≈ 1900 ₽,
  // кепка 850 ≈ 1450 ₽, бутылка 650 ≈ 980 ₽).
  const shopItems = await Promise.all([
    prisma.shopItem.create({
      data: {
        name: "Худи «Сибирские львы»",
        description:
          "Плотное худи с вышитым логотипом клуба. Начёс изнутри, карман-кенгуру, держит форму после стирки.",
        image: "/uploads/shop/hoodie.webp",
        price: 2600,
        points: 1500,
        categoryId: merch.id,
      },
    }),
    prisma.shopItem.create({
      data: {
        name: "Футболка «Сибирские львы»",
        description:
          "100 % хлопок, унисекс-крой. Чёрная или белая, размер выбирается при оформлении заказа. Стирка 30 °C.",
        image: "/uploads/shop/shirt.webp",
        price: 1900,
        points: 1100,
        categoryId: merch.id,
      },
    }),
    prisma.shopItem.create({
      data: {
        name: "Кепка с логотипом",
        description:
          "Классическая кепка с вышитым логотипом львов. Регулируемый ремешок, посадка 54–60.",
        // Аудит ассетов: файл cap.webp на самом деле содержит ФОТО КРУЖКИ
        // (кепка «носила» чужую картинку). Фото кепки появится после
        // съёмки — до тех пор честный глиф (козырёк, вид сбоку).
        image: null,
        price: 1450,
        points: 850,
        categoryId: accessories.id,
      },
    }),
    prisma.shopItem.create({
      data: {
        name: "Кружка «Львы»",
        description:
          "Фирменная кружка 350 мл с гравировкой логотипа. Керамика — можно в микроволновку и посудомойку.",
        // Настоящее фото кружки лежит в исторически названном cap.webp
        // (файл проверен визуально) — отдаём его законному владельцу.
        image: "/uploads/shop/cap.webp",
        price: 700,
        points: 400,
        categoryId: accessories.id,
      },
    }),
    prisma.shopItem.create({
      data: {
        name: "Бутылка спортивная",
        description:
          "Бутылка 0,65 л из нержавеющей стали. Не потеет в рюкзаке, крышка с фиксатором от протечек.",
        image: "/uploads/shop/bottle.webp",
        price: 980,
        points: 650,
        categoryId: accessories.id,
      },
    }),
    prisma.shopItem.create({
      data: {
        name: "Полотенце «Сибирские львы»",
        description:
          "Спортивное полотенце 70×140 см из микрофибры. Быстро сохнет и занимает мало места в сумке.",
        image: null, // фото появится после съёмки — SafeImage покажет заглушку
        price: 850,
        points: 500,
        categoryId: accessories.id,
      },
    }),
    // B-021: услуги ФОЦ — скидка 10% «Платиновому льву» (FA.02.01)
    prisma.shopItem.create({
      data: {
        name: "Абонемент в бассейн (10 посещений)",
        description:
          "10 посещений бассейна ФСЦ ТПУ. Действует 60 дней с активации, дорожка выбирается при записи.",
        image: "/uploads/shop/pool.webp",
        price: 1500,
        points: 150,
        categoryId: foc.id,
      },
    }),
    prisma.shopItem.create({
      data: {
        name: "Абонемент в тренажёрный зал (месяц)",
        description:
          "Безлимитный месяц тренажёрного зала ФСЦ ТПУ. Отсчёт с первого посещения, вечерние часы включены.",
        image: "/uploads/shop/gym.webp",
        price: 2000,
        points: 200,
        categoryId: foc.id,
      },
    }),
  ]);
  console.log(
    `  ✓ магазин: ${shopItems.length} товаров в 3 категориях (мерч 2 / услуги 2 / аксессуары 4 — как в новом дизайне)`,
  );

  /* ─── 2a. Этап 3 + Р1: варианты товаров — склад на варианте (D16) ─────── */
  // Худи и футболка — размерная линейка S–XXL. У футболки варианты =
  // размер × цвет (чёрный и белый: белый — S/M/L по одной штуке, итого 3 —
  // на карточке видно «Осталось 3», как в новом дизайне). Прочие товары —
  // единственный вариант «без размера» без цвета. Наличие = SUM(variant.stock).
  const apparelStock: Record<string, number> = {
    S: 8,
    M: 12,
    L: 12,
    XL: 10,
    XXL: 8,
  }; // худи (чёрный), сумма 50
  const shirtStock: Record<string, number> = {
    S: 20,
    M: 25,
    L: 25,
    XL: 15,
    XXL: 15,
  }; // футболка (чёрный), сумма 100
  const variantFor = (
    itemId: number,
    sizeCode: string,
    stock: number,
    sortOrder: number,
    colorCode?: string,
  ) =>
    prisma.shopItemVariant.create({
      data: {
        itemId,
        sizeId: sizeIdByCode[sizeCode],
        colorId: colorCode ? colorIdByCode[colorCode] : null,
        stock,
        sortOrder,
      },
    });

  const hoodieVariants = await Promise.all(
    (["S", "M", "L", "XL", "XXL"] as const).map((c, i) =>
      variantFor(shopItems[0].id, c, apparelStock[c], i + 1, "black"),
    ),
  );
  const shirtBlackVariants = await Promise.all(
    (["S", "M", "L", "XL", "XXL"] as const).map((c, i) =>
      variantFor(shopItems[1].id, c, shirtStock[c], i + 1, "black"),
    ),
  );
  const shirtWhiteVariants = await Promise.all(
    (["S", "M", "L"] as const).map((c, i) =>
      variantFor(shopItems[1].id, c, 1, i + 11, "white"),
    ),
  );
  const noSizeVariant = async (itemIndex: number, stock: number) =>
    variantFor(shopItems[itemIndex].id, "none", stock, 1);
  const capVariant = await noSizeVariant(2, 40); // кепка
  const mugVariant = await noSizeVariant(3, 60); // кружка
  const bottleVariant = await noSizeVariant(4, 30); // бутылка
  const towelVariant = await noSizeVariant(5, 25); // полотенце
  await noSizeVariant(6, 999); // бассейн
  await noSizeVariant(7, 999); // тренажёрный зал
  console.log(
    `  ✓ варианты: ${hoodieVariants.length + shirtBlackVariants.length + shirtWhiteVariants.length + 6} на ${shopItems.length} товаров (S–XXL на худи и футболке; у футболки — чёрный + белый; «без размера» на остальных)`,
  );

  /* ─── 3. Пользователи (B-012: UUID; пароли — для dev-login) ──────────── */
  const pwd = {
    user: await bcrypt.hash("user123", 10),
    captain: await bcrypt.hash("captain123", 10),
    fan: await bcrypt.hash("fan123", 10),
    // В2 (аудит): пароль сид-админа — из env; dev-дефолт оставлен для
    // локальной работы (в проде сид вообще не запускается — guard выше).
    admin: await bcrypt.hash(process.env.ADMIN_SEED_PASSWORD || "admin123", 10),
    pf: await bcrypt.hash("pf123", 10),
    member: await bcrypt.hash("member123", 10),
    pending: await bcrypt.hash("pending123", 10),
  };

  const user = await prisma.user.create({
    data: {
      email: "user@tpu.ru",
      passwordHash: pwd.user,
      firstName: "Иван",
      lastName: "Петров",
      middleName: "Сергеевич",
      username: "ivanPetrov",
      roleId: roleIds.USER,
      group: "8А92",
      faculty: "Инженерная школа информационных технологий и робототехники",
      totalPoints: 680, // баланс — тратится в магазине
      lifetimePoints: 2430, // уровень (Серебряный лев) — не тратится; заработано 2430, потрачено 1750 → 680
      physEdBonus: 96, // B-016: накопленный бонус физ-ры
      physEdBonusPercent: 10, // B-016: снимок % с уровня (Серебряный лев)
      currentLevelId: 3,
    },
  });
  const captain = await prisma.user.create({
    data: {
      email: "captain@tpu.ru",
      passwordHash: pwd.captain,
      firstName: "Мария",
      lastName: "Ковалёва",
      middleName: "Андреевна",
      username: "mariaKovaleva",
      roleId: roleIds.USER,
      group: "8Б41",
      faculty: "Инженерная школа неразрушающего контроля",
      totalPoints: 2750,
      lifetimePoints: 2900, // Золотой лев
      physEdBonus: 210,
      physEdBonusPercent: 15, // B-016: снимок % с уровня (Золотой лев)
      currentLevelId: 4,
    },
  });
  const fan = await prisma.user.create({
    data: {
      email: "fan@tpu.ru",
      passwordHash: pwd.fan,
      firstName: "Дмитрий",
      lastName: "Сидоров",
      username: "dmitrySidorov",
      roleId: roleIds.USER,
      group: "7В11",
      faculty: "Инженерная школа энергетики",
      totalPoints: 40,
      lifetimePoints: 40,
      physEdBonus: 4,
      physEdBonusPercent: 2, // B-016: снимок % с уровня (Регистрация)
      currentLevelId: 1,
    },
  });
  const admin = await prisma.user.create({
    data: {
      email: "admin@tpu.ru",
      passwordHash: pwd.admin,
      firstName: "Администратор",
      lastName: "Системы",
      username: "admin",
      roleId: roleIds.ADMIN,
    },
  });
  const pf = await prisma.user.create({
    data: {
      email: "pf@tpu.ru",
      passwordHash: pwd.pf,
      firstName: "Елена",
      lastName: "Фомина",
      middleName: "Викторовна",
      username: "pfFomina",
      roleId: roleIds.PF, // B-022: кафедра ФФК — экспорт бонусов
      group: "кафедра ФВиС",
      faculty: "Физкультурно-оздоровительный центр",
    },
  });
  const alexey = await prisma.user.create({
    data: {
      email: "alexey@tpu.ru",
      passwordHash: pwd.member,
      firstName: "Алексей",
      lastName: "Смирнов",
      username: "alexeySmirnov",
      roleId: roleIds.USER,
      group: "8А92",
      faculty: "Инженерная школа информационных технологий и робототехники",
      totalPoints: 120,
      lifetimePoints: 120,
      physEdBonus: 12,
      physEdBonusPercent: 2, // B-016: снимок % с уровня
      currentLevelId: 1,
    },
  });
  const olga = await prisma.user.create({
    data: {
      email: "olga@tpu.ru",
      passwordHash: pwd.member,
      firstName: "Ольга",
      lastName: "Кузнецова",
      username: "olgaKuznetsova",
      roleId: roleIds.USER,
      group: "6П31",
      faculty: "Инженерная школа природных ресурсов",
      totalPoints: 75,
      lifetimePoints: 75,
      physEdBonus: 7,
      physEdBonusPercent: 2, // B-016: снимок % с уровня
      currentLevelId: 1,
    },
  });
  const igor = await prisma.user.create({
    data: {
      email: "igor@tpu.ru",
      passwordHash: pwd.pending,
      firstName: "Игорь",
      lastName: "Волков",
      username: "igorVolkov",
      roleId: roleIds.USER,
      group: "8А92",
      faculty: "Инженерная школа информационных технологий и робототехники",
    },
  });
  const anna = await prisma.user.create({
    data: {
      email: "anna@tpu.ru",
      passwordHash: pwd.pending,
      firstName: "Анна",
      lastName: "Лебедева",
      username: "annaLebedeva",
      roleId: roleIds.USER,
      group: "4М21",
      faculty: "Институт кибернетики",
    },
  });
  console.log(`  ✓ пользователей: 9 (USER×6, ADMIN, PF, +2 заявки pending)`);

  /* ─── 4. Мероприятия (даты относительно «сегодня») ───────────────────── */
  const e1 = await prisma.event.create({
    data: {
      title: "Межфакультетский кубок по футболу",
      description: "Ежегодный турнир сборных факультетов. Формат — 11×11.",
      fullDescription:
        "Межфакультетский кубок по футболу — традиционное соревнование среди студентов ТПУ. Турнир проводится по системе плей-офф с групповым этапом. Каждая команда состоит из 11 игроков основного состава и до 7 запасных. Заявки подаются через капитана команды.",
      eventTypeId: eventTypeIds.sport,
      sportId: sportIds.football, // Э2 (D21): вид спорта вместо category
      statusId: statusIds.published,
      startDate: daysFromNow(7, 15),
      endDate: daysFromNow(7, 18),
      registrationDeadline: daysFromNow(5, 23, 59),
      participantPoints: 150,
      fanPoints: 30,
      maxParticipants: 200,
      location: "Стадион «Политехник»",
      address: "ул. Спортивная, 15",
      contactEmail: "sport@university.ru",
      contactPhone: "+7 (999) 123-45-67",
      duration: "3 часа",
      level: "Любительский",
      format: "11x11, групповой этап + плей-офф",
      rules: "Игра по правилам ФИФА. 2 тайма по 35 минут.",
      equipment: "Мяч размера 5, щитки обязательны",
      requirements: "Спортивная форма, медицинский допуск",
      tier: "univ",
    },
  });
  const e2 = await prisma.event.create({
    data: {
      title: "Стритбольный марафон 3x3",
      description: "Уличный баскетбол 3×3 — команды по 3 человека.",
      fullDescription:
        "Стритбольный марафон — энергичный турнир в формате уличного баскетбола. Команды из 3 игроков, олимпийская система. Регистрация командой через капитана или индивидуально.",
      eventTypeId: eventTypeIds.sport,
      sportId: sportIds.basketball_3x3, // стритбол 3×3 (e2)
      statusId: statusIds.published,
      startDate: daysFromNow(14, 12),
      endDate: daysFromNow(14, 16),
      registrationDeadline: daysFromNow(12, 23, 59),
      participantPoints: 100,
      fanPoints: 25,
      maxParticipants: 80,
      location: "Открытая площадка М2",
      address: "ул. Молодёжная, 8",
      contactEmail: "basket@university.ru",
      contactPhone: "+7 (999) 234-56-78",
      duration: "4 часа",
      level: "Любительский",
      format: "3x3, олимпийская система",
      rules: "Правила FIBA 3x3. Матч до 21 очка.",
      equipment: "Мяч размера 6",
      requirements: "Спортивная форма, баскетбольная обувь",
      tier: "inst",
    },
  });
  const e3 = await prisma.event.create({
    data: {
      title: "Ночная лига волейбола",
      description: "Серия ночных матчей по волейболу 6×6.",
      fullDescription:
        "Ночная лига волейбола — уникальное событие для любителей вечернего спорта. Команды 6×6, круговая система + плей-офф. Основная команда турнира — «Снежные барсы».",
      eventTypeId: eventTypeIds.sport,
      sportId: sportIds.volleyball,
      statusId: statusIds.published,
      startDate: daysFromNow(3, 19),
      endDate: daysFromNow(3, 22),
      registrationDeadline: daysFromNow(1, 23, 59),
      participantPoints: 120,
      fanPoints: 40,
      maxParticipants: 100,
      location: "Спорткомплекс «Здоровье»",
      address: "пр. Спортивный, 25",
      contactEmail: "volley@university.ru",
      contactPhone: "+7 (999) 345-67-89",
      duration: "3 часа",
      level: "Средний",
      format: "6x6, круговая + плей-офф",
      rules: "Матч до 3 сетов по 25 очков.",
      equipment: "Мячи предоставляются",
      requirements: "Спортивная форма, наколенники",
      tier: "dorm",
    },
  });
  const e4 = await prisma.event.create({
    data: {
      title: "Заплыв «Буревестник»",
      description: "Соревнования по плаванию — топовое событие сезона.",
      fullDescription:
        "Заплыв «Буревестник» — ежегодные соревнования по плаванию среди студентов. Дистанции 50/100/200 м вольным стилем. Требуется медицинская справка для бассейна.",
      eventTypeId: eventTypeIds.sport,
      sportId: sportIds.swimming,
      statusId: statusIds.published,
      startDate: daysFromNow(30, 10),
      endDate: daysFromNow(30, 14),
      registrationDeadline: daysFromNow(27, 23, 59),
      participantPoints: 200,
      fanPoints: 15,
      maxParticipants: 60,
      location: "Университетский бассейн",
      address: "ул. Академическая, 12",
      contactEmail: "swim@university.ru",
      contactPhone: "+7 (999) 456-78-90",
      duration: "4 часа",
      level: "Любительский",
      format: "Заплыв на время, 50/100/200 м",
      rules: "Старт по свистку, финиш по касанию.",
      equipment: "Шапочка, очки для плавания",
      requirements: "Медицинская справка для бассейна",
      tier: "top",
    },
  });
  // Прошедшие события (вкладка «Прошедшие», отметка присутствия уже была)
  const e5 = await prisma.event.create({
    data: {
      title: "Турнир по настольному теннису",
      description:
        "Личный турнир по настольному теннису институтского масштаба.",
      fullDescription:
        "Турнир по настольному теннису среди студентов. Сетка до 2 побед, категории по уровню. Победители получили призовые баллы.",
      eventTypeId: eventTypeIds.sport,
      sportId: sportIds.table_tennis,
      statusId: statusIds.published,
      startDate: daysFromNow(-10, 14),
      endDate: daysFromNow(-10, 18),
      registrationDeadline: daysFromNow(-12, 23, 59),
      participantPoints: 60,
      fanPoints: 10,
      maxParticipants: 64,
      location: "Зал №3, учебный корпус 11",
      address: "пр. Ленина, 2",
      contactEmail: "tt@university.ru",
      contactPhone: "+7 (999) 567-89-01",
      duration: "4 часа",
      level: "Любительский",
      format: "Личная сетка до 2 побед",
      rules: "Правила ITTF.",
      equipment: "Ракетки предоставляются",
      requirements: "Смогут участвовать все желающие",
      tier: "inst",
    },
  });
  const e6 = await prisma.event.create({
    data: {
      title: "Лыжный кросс «Политехник»",
      description: "Массовый лыжный кросс в университетском лесопарке.",
      fullDescription:
        "Традиционный лыжный кросс: дистанции 3 и 5 км свободным стилем. Масс-старт по возрастным группам, всем финишировавшим — баллы участника.",
      eventTypeId: eventTypeIds.sport,
      sportId: sportIds.ski,
      statusId: statusIds.published,
      startDate: daysFromNow(-25, 11),
      endDate: daysFromNow(-25, 14),
      registrationDeadline: daysFromNow(-27, 23, 59),
      participantPoints: 50,
      fanPoints: 10,
      maxParticipants: 300,
      location: "Университетский лесопарк",
      address: "Лесопарк «Политехник»",
      contactEmail: "ski@university.ru",
      contactPhone: "+7 (999) 678-90-12",
      duration: "3 часа",
      level: "Любительский",
      format: "Масс-старт, 3/5 км",
      rules: "Свободный стиль.",
      equipment: "Лыжи, палки",
      requirements: "Лыжный инвентарь",
      tier: "dorm",
    },
  });
  // B-031: учебно-научные мероприятия (тип 'study') — по ним считаются
  // ачивки за учёбу. Оба прошедшие, с отметкой присутствия Ивана.
  const e7 = await prisma.event.create({
    data: {
      title: "Студенческая олимпиада по физике",
      description: "Внутренняя олимпиада ИШИТР: задачи повышенной сложности.",
      fullDescription:
        "Олимпиада по физике среди студентов первого-третьего курсов. Индивидуальный зачёт, 5 задач по 10 баллов, работа письменно в течение трёх часов. Призёрам — повышенные баллы активности в зачёт клуба.",
      eventTypeId: eventTypeIds.study,
      // вид спорта не задаём: учебное мероприятие (sportId = NULL)
      statusId: statusIds.completed,
      startDate: daysFromNow(-45, 10),
      endDate: daysFromNow(-45, 13),
      registrationDeadline: daysFromNow(-47, 23, 59),
      participantPoints: 10,
      fanPoints: 0,
      maxParticipants: 120,
      location: "Лекционный корпус, ауд. 215",
      address: "пр. Ленина, 30",
      contactEmail: "olymp@university.ru",
      contactPhone: "+7 (999) 701-23-45",
      duration: "3 часа",
      level: "Открытый",
      format: "Индивидуальный письменный зачёт, 5 задач",
      rules: "Письменные решения проверяет жюри кафедры.",
      equipment: "Калькулятор разрешён",
      requirements: "Знание курса общей физики",
      tier: "dorm",
    },
  });
  const e8 = await prisma.event.create({
    data: {
      title: "Конференция «Спорт, наука, жизнь»",
      description: "Студенческая научно-практическая конференция клуба.",
      fullDescription:
        "Ежегодная конференция клуба «Сибирские львы»: доклады студентов о применении науки в спорте, секции «Спортивная медицина», «Аналитика и статистика», «Организация студенческого спорта». Участие с докладом — баллы активности клуба.",
      eventTypeId: eventTypeIds.study,
      // вид спорта не задаём: учебное мероприятие (sportId = NULL)
      statusId: statusIds.completed,
      startDate: daysFromNow(-18, 12),
      endDate: daysFromNow(-18, 17),
      registrationDeadline: daysFromNow(-21, 23, 59),
      participantPoints: 15,
      fanPoints: 0,
      maxParticipants: 80,
      location: "Конференц-зал НК, корп. 10",
      address: "ул. Усова, 7",
      contactEmail: "conf@university.ru",
      contactPhone: "+7 (999) 702-34-56",
      duration: "5 часов",
      level: "Открытый",
      format: "Доклады 10 минут + обсуждение, 3 секции",
      rules: "Тезисы подаются за неделю до конференции.",
      equipment: "Проектор и ноутбук предоставляются",
      requirements: "Регистрация с тезисами доклада",
      tier: "inst",
    },
  });
  console.log(
    `  ✓ мероприятий: 8 (4 будущих + 4 прошедших: спорт ×2 + учёба ×2; tier: univ/inst/dorm/top)`,
  );
  console.log(
    "  ✓ виды спорта проставлены: футбол, баскетбол 3×3, волейбол, плавание, настольный теннис, лыжи; учебные — без вида",
  );

  /* ─── 5. Регистрации (B-013, B-015, B-018) ──────────────────────────── */
  // Предстоящие
  await prisma.eventRegistration.create({
    data: { userId: user.id, eventId: e1.id, registrationType: "participant" },
  });
  await prisma.eventRegistration.create({
    data: {
      userId: user.id,
      eventId: e2.id,
      registrationType: "participant",
      isCaptain: true,
    },
  });
  await prisma.eventRegistration.create({
    data: { userId: fan.id, eventId: e1.id, registrationType: "fan" },
  });
  await prisma.eventRegistration.create({
    data: { userId: fan.id, eventId: e3.id, registrationType: "fan" },
  });
  await prisma.eventRegistration.create({
    data: {
      userId: captain.id,
      eventId: e3.id,
      registrationType: "participant",
      isCaptain: true,
    },
  });
  // Одобренные члены команды авто-регистрируются (логика TeamMember approve)
  await prisma.eventRegistration.create({
    data: {
      userId: alexey.id,
      eventId: e3.id,
      registrationType: "participant",
    },
  });
  await prisma.eventRegistration.create({
    data: { userId: olga.id, eventId: e3.id, registrationType: "participant" },
  });
  // Этап 4 (D6/К1): повторный вход — Ольга отменилась на кубок по футболу
  // и передумала: старая строка = история (cancelled), новая — активна.
  await prisma.eventRegistration.create({
    data: {
      userId: olga.id,
      eventId: e1.id,
      registrationType: "participant",
      status: "cancelled",
      registeredAt: daysFromNow(-8),
      cancelledAt: daysFromNow(-6),
      cancelReason: "Не смогла прийти — пересдача",
    },
  });
  await prisma.eventRegistration.create({
    data: {
      userId: olga.id,
      eventId: e1.id,
      registrationType: "participant",
      registeredAt: daysFromNow(-2),
    },
  });

  // Прошедшие — с отметкой присутствия и начислением (B-018)
  await prisma.eventRegistration.create({
    data: {
      userId: user.id,
      eventId: e5.id,
      registrationType: "participant",
      status: "attended",
      result: "prize", // 2 место — приз по матрице inst=40
      pointsAwarded: 40,
      hasNomination: true,
      isInUniversityTeam: false,
    },
  });
  await prisma.eventRegistration.create({
    data: {
      userId: captain.id,
      eventId: e6.id,
      registrationType: "participant",
      status: "attended",
      result: "winner",
      pointsAwarded: 40, // dorm winner
      isInUniversityTeam: true,
    },
  });
  // B-031: Иван на учебно-научных мероприятиях (ачивки за учёбу).
  await prisma.eventRegistration.create({
    data: {
      userId: user.id,
      eventId: e7.id,
      registrationType: "participant",
      status: "attended",
      result: "participation",
      pointsAwarded: 10,
    },
  });
  await prisma.eventRegistration.create({
    data: {
      userId: user.id,
      eventId: e8.id,
      registrationType: "participant",
      status: "attended",
      result: "participation",
      pointsAwarded: 15,
    },
  });
  console.log(
    "  ✓ регистрации: 13 (участник/болельщик/капитан + 4 с отметкой присутствия, из них 2 учебных; у Ольги — отмена и повторный вход)",
  );

  /* ─── 6. КОМАНДЫ (регистрация команды с капитаном) ──────────────────── */
  // «Снежные барсы» — волейбол (e3), капитан Мария. Есть одобренные
  // участники И заявки pending/rejected — капитану есть что рассмотреть.
  const barss = await prisma.team.create({
    data: {
      eventId: e3.id,
      name: "Снежные барсы",
      captainId: captain.id,
      members: {
        create: [
          // Этап 4: eventId обязателен (копия из команды); у решённых —
          // decidedAt/decidedBy (кем и когда решено).
          {
            userId: captain.id,
            eventId: e3.id,
            status: "approved",
            decidedAt: daysFromNow(-5),
            decidedById: captain.id,
          },
          {
            userId: alexey.id,
            eventId: e3.id,
            status: "approved",
            decidedAt: daysFromNow(-5),
            decidedById: captain.id,
          },
          {
            userId: olga.id,
            eventId: e3.id,
            status: "approved",
            decidedAt: daysFromNow(-5),
            decidedById: captain.id,
          },
          { userId: igor.id, eventId: e3.id, status: "pending" },
          {
            userId: anna.id,
            eventId: e3.id,
            status: "rejected",
            decidedAt: daysFromNow(-3),
            decidedById: captain.id,
          },
          // Этап 4 (D6): повторная заявка после отклонения — НОВАЯ строка,
          // старая остаётся историей (частичная уникальность разрешает).
          {
            userId: anna.id,
            eventId: e3.id,
            status: "pending",
            joinedAt: daysFromNow(-1),
          },
        ],
      },
    },
  });
  // «Томичи» — стритбол (e2), капитан Иван. Заявка от Дмитрия — pending,
  // чтобы под dev-login'ом user можно было одобрить/отклонить её в UI.
  const tomichi = await prisma.team.create({
    data: {
      eventId: e2.id,
      name: "Томичи",
      captainId: user.id,
      members: {
        create: [
          {
            userId: user.id,
            eventId: e2.id,
            status: "approved",
            decidedAt: daysFromNow(-4),
            decidedById: user.id,
          },
          {
            userId: fan.id,
            eventId: e2.id,
            status: "pending",
            joinedAt: daysFromNow(-2),
          },
          // Этап 4: left — Алексей вступил, ВЫШЕЛ (слот освободился),
          // затем собрал состав в «Снежных барсах»; строка = история.
          {
            userId: alexey.id,
            eventId: e2.id,
            status: "left",
            joinedAt: daysFromNow(-6),
          },
        ],
      },
    },
  });
  console.log(
    `  ✓ команды: «${barss.name}» (6 строк: 3 approved, 2 pending — Игорь и Анна-повторно, 1 rejected), «${tomichi.name}» (капитан + заявка + выход/left)`,
  );

  /* ─── 7. Заказы (B-020: через справочник статусов) ──────────────────── */
  // Этап 5: у каждого заказа — точка выдачи + снапшот адреса (D17),
  // сквозной номер TPU-2026-… и таймлайн OrderStatusHistory (даты фактов —
  // только из истории, не из статуса). Кто менял статус — админ.
  // История Ивана: завершённый заказ
  const order1 = await prisma.order.create({
    data: {
      userId: user.id,
      totalPoints: 400,
      statusId: st.completed.id,
      createdAt: daysFromNow(-40),
      number: "TPU-2026-0001",
      pickupPointId: pickupPoint1.id,
      pickupAddress: pickupPoint1.address,
      statusHistory: {
        create: [
          { toStatusId: st.pending.id, createdAt: daysFromNow(-40) },
          {
            fromStatusId: st.pending.id,
            toStatusId: st.preparing.id,
            changedById: admin.id,
            createdAt: daysFromNow(-38),
          },
          {
            fromStatusId: st.preparing.id,
            toStatusId: st.ready.id,
            changedById: admin.id,
            createdAt: daysFromNow(-35),
          },
          {
            fromStatusId: st.ready.id,
            toStatusId: st.completed.id,
            changedById: admin.id,
            createdAt: daysFromNow(-29),
          },
        ],
      },
      items: {
        create: [
          {
            productId: shopItems[3].id,
            variantId: mugVariant.id,
            sizeLabel: "Без размера",
            name: shopItems[3].name,
            image: shopItems[3].image ?? "",
            points: shopItems[3].points,
            quantity: 1,
            linePoints: 400,
          },
        ],
      },
    },
  });
  // Готов к выдаче — «Заказ готов, ждём в спортклубе». Э5/D19: админ уже
  // отправил ОДНО напоминание кнопкой (pickupReminderSentAt/Count).
  const order2 = await prisma.order.create({
    data: {
      userId: user.id,
      totalPoints: 850,
      statusId: st.ready.id,
      createdAt: daysFromNow(-3),
      number: "TPU-2026-0002",
      pickupPointId: pickupPoint1.id,
      pickupAddress: pickupPoint1.address,
      pickupReminderSentAt: daysFromNow(-1, 10),
      pickupReminderCount: 1,
      // Вопрос 2 аудита: демо-код получения (виден в уведомлении/письме).
      pickupCode: "205814",
      statusHistory: {
        create: [
          { toStatusId: st.pending.id, createdAt: daysFromNow(-3) },
          {
            fromStatusId: st.pending.id,
            toStatusId: st.preparing.id,
            changedById: admin.id,
            createdAt: daysFromNow(-2),
          },
          {
            fromStatusId: st.preparing.id,
            toStatusId: st.ready.id,
            changedById: admin.id,
            createdAt: daysFromNow(-1),
          },
        ],
      },
      items: {
        create: [
          {
            productId: shopItems[2].id,
            variantId: capVariant.id,
            sizeLabel: "Без размера",
            name: shopItems[2].name,
            image: shopItems[2].image ?? "",
            points: shopItems[2].points,
            quantity: 1,
            linePoints: 850,
          },
        ],
      },
    },
  });
  // Свежий pending — демо state machine (отменить/подтвердить)
  const order3 = await prisma.order.create({
    data: {
      userId: user.id,
      totalPoints: 500,
      statusId: st.pending.id,
      createdAt: daysFromNow(-1),
      number: "TPU-2026-0003",
      pickupPointId: pickupPoint1.id,
      pickupAddress: pickupPoint1.address,
      statusHistory: {
        create: [{ toStatusId: st.pending.id, createdAt: daysFromNow(-1) }],
      },
      items: {
        create: [
          {
            productId: shopItems[5].id,
            variantId: towelVariant.id,
            sizeLabel: "Без размера",
            name: shopItems[5].name,
            image: shopItems[5].image ?? "",
            points: shopItems[5].points,
            quantity: 1,
            linePoints: 500,
          },
        ],
      },
    },
  });
  // Мария: заказ в обработке — футболка с выбранным размером и цветом
  // (демо Э3/Р1: строка заказа несёт variantId + снапшот sizeLabel).
  const order4 = await prisma.order.create({
    data: {
      userId: captain.id,
      totalPoints: 1100,
      statusId: st.preparing.id,
      createdAt: daysFromNow(-2),
      number: "TPU-2026-0004",
      pickupPointId: pickupPoint1.id,
      pickupAddress: pickupPoint1.address,
      statusHistory: {
        create: [
          { toStatusId: st.pending.id, createdAt: daysFromNow(-2) },
          {
            fromStatusId: st.pending.id,
            toStatusId: st.preparing.id,
            changedById: admin.id,
            createdAt: daysFromNow(-1),
          },
        ],
      },
      items: {
        create: [
          {
            productId: shopItems[1].id,
            variantId: shirtBlackVariants[1].id, // футболка, размер M, чёрный
            sizeLabel: "M",
            name: shopItems[1].name,
            image: shopItems[1].image ?? "",
            points: shopItems[1].points,
            quantity: 1,
            linePoints: 1100,
          },
        ],
      },
    },
  });
  console.log(
    "  ✓ заказы: 4 (completed/ready/pending у Ивана, preparing у Марии) — точка выдачи, номер TPU-2026-… и таймлайн у каждого",
  );

  /* ─── 8. История баллов (B-022: entryType) ──────────────────────────── */
  await prisma.pointsHistory.createMany({
    data: [
      // Иван: заработал 2430 (lifetime, Серебряный лев), потратил 1750
      // (кружка 400 + кепка 850 + полотенце 500) → остаток 680
      {
        userId: user.id,
        points: 500,
        reason: "Участие: «Лыжный кросс Политехник» (прошлый сезон)",
        entryType: "points",
        createdAt: daysFromNow(-120),
      },
      {
        userId: user.id,
        points: 90,
        reason: "Победа: мини-футбольная лига общежития",
        entryType: "points",
        createdAt: daysFromNow(-90),
      },
      {
        userId: user.id,
        points: 1780,
        reason: "Приз: «Межфакультетский кубок по футболу» (2 место)",
        entryType: "points",
        createdAt: daysFromNow(-60),
      },
      {
        userId: user.id,
        points: 20,
        reason: "Участие: «Зарядка со львом»",
        entryType: "points",
        createdAt: daysFromNow(-45),
      },
      {
        userId: user.id,
        points: 40,
        reason:
          "Приз: «Турнир по настольному теннису» (inst/prize, отметка присутствия)",
        entryType: "points",
        createdAt: daysFromNow(-10),
      },
      {
        userId: user.id,
        points: -400,
        reason: "Покупка: Кружка «Львы» (заказ TPU-2026-0001)",
        entryType: "purchase",
        createdAt: daysFromNow(-40),
      },
      {
        userId: user.id,
        points: -850,
        reason: "Покупка: Кепка с логотипом (заказ TPU-2026-0002)",
        entryType: "purchase",
        createdAt: daysFromNow(-3),
      },
      {
        userId: user.id,
        points: -500,
        reason: "Покупка: Полотенце «Сибирские львы» (заказ TPU-2026-0003)",
        entryType: "purchase",
        createdAt: daysFromNow(-1),
      },
      // Бонусы физ-ры Ивана (для экспорта кафедрой ФФК)
      {
        userId: user.id,
        points: 50,
        reason: "«Межфакультетский кубок»: дублирование 10% (Серебряный лев)",
        entryType: "phys_ed_bonus",
        createdAt: daysFromNow(-60),
      },
      {
        userId: user.id,
        points: 24,
        reason: "«Настольный теннис»: дублирование в физ-ру",
        entryType: "phys_ed_bonus",
        createdAt: daysFromNow(-10),
      },
      {
        userId: user.id,
        points: 22,
        reason: "«Лыжный кросс»: дублирование в физ-ру",
        entryType: "phys_ed_bonus",
        createdAt: daysFromNow(-120),
      },
      // Мария
      {
        userId: captain.id,
        points: 1200,
        reason: "Сезон «Сибирских львов» — активное участие",
        entryType: "points",
        createdAt: daysFromNow(-150),
      },
      {
        userId: captain.id,
        points: 1500,
        reason: "Победа: «Заплыв Буревестник» (top/winner)",
        entryType: "points",
        createdAt: daysFromNow(-80),
      },
      {
        userId: captain.id,
        points: 200,
        reason: "Капитанский бонус: 3 события с командой",
        entryType: "points",
        createdAt: daysFromNow(-70),
      },
      {
        userId: captain.id,
        points: 40,
        reason: "Победа: «Лыжный кросс Политехник» (dorm/winner)",
        entryType: "points",
        createdAt: daysFromNow(-25),
      },
      {
        userId: captain.id,
        points: -1100,
        reason:
          "Покупка: Футболка «Сибирские львы», размер M, чёрный (заказ TPU-2026-0004)",
        entryType: "purchase",
        createdAt: daysFromNow(-2),
      },
      {
        userId: captain.id,
        points: 180,
        reason: "«Заплыв Буревестник»: дублирование в физ-ру",
        entryType: "phys_ed_bonus",
        createdAt: daysFromNow(-80),
      },
      {
        userId: captain.id,
        points: 30,
        reason: "«Лыжный кросс»: дублирование в физ-ру",
        entryType: "phys_ed_bonus",
        createdAt: daysFromNow(-25),
      },
      // Дмитрий
      {
        userId: fan.id,
        points: 40,
        reason: "Болельщик: «Ночная лига волейбола»",
        entryType: "points",
        createdAt: daysFromNow(-30),
      },
      {
        userId: fan.id,
        points: 4,
        reason: "«Ночная лига волейбола»: дублирование в физ-ру",
        entryType: "phys_ed_bonus",
        createdAt: daysFromNow(-30),
      },
    ],
  });
  console.log(
    "  ✓ история баллов: 21 запись (points / purchase / phys_ed_bonus)",
  );

  /* ─── 9. Уведомления ────────────────────────────────────────────────── */
  await prisma.notification.createMany({
    data: [
      // Иван. Этап 7: диплинки linkType/linkId (order | event | team),
      // у прочитанных — readAt; dedupeKey — защита от дублей события.
      {
        userId: user.id,
        title: "Регистрация подтверждена",
        message:
          "Вы записаны участником на «Межфакультетский кубок по футболу». Не забудьте форму!",
        type: "event_registration",
        linkType: "event",
        linkId: e1.id,
        createdAt: daysFromNow(-5),
      },
      {
        userId: user.id,
        title: "Вы назначены капитаном",
        message:
          "Команда «Томичи» на стритбольный марафон создана. Ждите заявок от участников.",
        type: "success",
        // linkId — id МЕРОПРИЯТИЯ: диплинк открывает страницу события,
        // где живёт команда (раньше вёл в личный кабинет).
        linkType: "team",
        linkId: e2.id,
        createdAt: daysFromNow(-4),
      },
      {
        userId: user.id,
        title: "Новая заявка в команду",
        message:
          "Дмитрий Сидоров подал заявку на вступление в «Томичи». Рассмотрите её на странице мероприятия.",
        type: "team_request",
        linkType: "team",
        linkId: e2.id,
        dedupeKey: `team_${tomichi.id}_request_${fan.id}`,
        createdAt: daysFromNow(-2),
      },
      {
        userId: user.id,
        title: "Заказ готов к выдаче",
        message:
          "Ваш заказ TPU-2026-0002 (Кепка с логотипом) готов. Ждём вас в точке выдачи №1. Код получения: 205814 — назовите его при выдаче.",
        type: "order_status",
        linkType: "order",
        linkId: order2.id,
        dedupeKey: `order_${order2.id}_ready`,
        createdAt: daysFromNow(-1),
      },
      {
        userId: user.id,
        title: "Баллы начислены",
        message:
          "Начислено 40 баллов за призовое место в «Турнир по настольному теннису».",
        type: "points_earned",
        linkType: "event",
        linkId: e5.id,
        createdAt: daysFromNow(-10),
      },
      {
        userId: user.id,
        title: "Напоминание о мероприятии",
        message:
          "«Ночная лига волейбола» уже через 3 дня — команда «Снежные барсы» ждёт вас в составе!",
        type: "event_reminder",
        linkType: "event",
        linkId: e3.id,
        createdAt: daysFromNow(-1),
      },
      // Мария
      {
        userId: captain.id,
        title: "Новая заявка в команду",
        message:
          "Игорь Волков подал заявку в «Снежные барсы». Рассмотрите её на странице мероприятия.",
        type: "team_request",
        // linkId — id мероприятия e3 (волейбол): диплинк открывает
        // страницу события, где капитан рассматривает заявку.
        linkType: "team",
        linkId: e3.id,
        dedupeKey: `team_${barss.id}_request_${igor.id}`,
        createdAt: daysFromNow(-2),
      },
      {
        userId: captain.id,
        title: "Заказ готовится",
        message:
          "Ваш заказ TPU-2026-0004 (Худи «Сибирские львы», размер M) готовится.",
        type: "order_status",
        linkType: "order",
        linkId: order4.id,
        dedupeKey: `order_${order4.id}_preparing`,
        createdAt: daysFromNow(-2),
        isRead: true,
        readAt: daysFromNow(-1, 9),
      },
      {
        userId: captain.id,
        title: "Баллы начислены",
        message: "Начислено 40 баллов за победу в «Лыжный кросс Политехник».",
        type: "points_earned",
        linkType: "event",
        linkId: e6.id,
        createdAt: daysFromNow(-25),
      },
      // Дмитрий
      {
        userId: fan.id,
        title: "Заявка отправлена",
        message:
          "Ваша заявка в команду «Томичи» отправлена капитану. Ожидайте решения.",
        type: "team_request",
        linkType: "team",
        linkId: tomichi.id,
        createdAt: daysFromNow(-2),
      },
      {
        userId: fan.id,
        title: "Регистрация подтверждена",
        message:
          "Вы записаны болельщиком на «Межфакультетский кубок по футболу».",
        type: "event_registration",
        linkType: "event",
        linkId: e1.id,
        createdAt: daysFromNow(-5),
      },
    ],
  });
  console.log(
    "  ✓ уведомлений: 11 (заявки/заказы/баллы — с диплинками; прочитанное — с readAt; у трёх — dedupeKey)",
  );

  /* ─── 10. История уровней и призы (B-019) ───────────────────────────── */
  await prisma.levelHistory.createMany({
    data: [
      {
        userId: user.id,
        fromLevel: 1,
        toLevel: 2,
        points: 500,
        createdAt: daysFromNow(-120),
      },
      {
        userId: user.id,
        fromLevel: 2,
        toLevel: 3,
        points: 1200,
        createdAt: daysFromNow(-60),
      },
      {
        userId: captain.id,
        fromLevel: 1,
        toLevel: 2,
        points: 500,
        createdAt: daysFromNow(-150),
      },
      {
        userId: captain.id,
        fromLevel: 2,
        toLevel: 3,
        points: 1200,
        createdAt: daysFromNow(-100),
      },
      {
        userId: captain.id,
        fromLevel: 3,
        toLevel: 4,
        points: 2500,
        createdAt: daysFromNow(-80),
      },
    ],
  });
  await prisma.awardedPrize.createMany({
    data: [
      {
        userId: user.id,
        levelId: 2,
        prize: "Ручка",
        createdAt: daysFromNow(-120),
      },
      {
        userId: user.id,
        levelId: 3,
        prize: "Блокнот",
        createdAt: daysFromNow(-60),
      },
      {
        userId: captain.id,
        levelId: 2,
        prize: "Ручка",
        createdAt: daysFromNow(-150),
      },
      {
        userId: captain.id,
        levelId: 3,
        prize: "Блокнот",
        createdAt: daysFromNow(-100),
      },
      {
        userId: captain.id,
        levelId: 4,
        prize: "Сумка для обуви / Бутылка / Кепка",
        createdAt: daysFromNow(-80),
      },
    ],
  });
  console.log("  ✓ история уровней: 5 переходов; призов: 5");

  /* ─── 11. Аудит (B-030) ─────────────────────────────────────────────── */
  await prisma.auditLog.createMany({
    data: [
      {
        userId: admin.id,
        action: "seed",
        entity: "System",
        payload: JSON.stringify({ message: "Полное начальное наполнение БД" }),
      },
      {
        userId: admin.id,
        action: "attendance.mark",
        entity: "EventRegistration",
        payload: JSON.stringify({
          eventId: e5.id,
          userId: user.id,
          result: "prize",
        }),
        createdAt: daysFromNow(-10),
      },
      {
        userId: admin.id,
        action: "order.status",
        entity: "Order",
        payload: JSON.stringify({ orderId: 2, from: "pending", to: "ready" }),
        createdAt: daysFromNow(-3),
      },
    ],
  });

  /* ─── 12. Достижения (B-031): полка трофеев ─────────────────────────── */
  // Выдачи демо-аккаунтов: пожизненные — просто дата (seasonId NULL);
  // сезонные — FK на Season + снапшот порога awardedTarget (Э6, D14:
  // порог правится только между сезонами, снапшот защищает историю).
  // Автосинхронизация (club_open, серии с прогрессом) доначислит при
  // первом GET /profile/achievements. Кубки званий НЕ выдаются ачивками —
  // они приходят из levelHistory (см. блок выше): полка показывает их
  // проекцией LevelHistory/AwardedPrize.
  const achievementIdByCode = Object.fromEntries(
    (
      await prisma.achievement.findMany({
        select: { id: true, code: true },
      })
    ).map((a) => [a.code, a.id]),
  ) as Record<string, number>;
  await prisma.userAchievement.createMany({
    data: [
      // Иван (Серебряный лев, lifetime 1450; осень 2025/26 на полке:
      // грамота + два значка/медали; синк покажет прогресс 3/20 стартов).
      {
        userId: user.id,
        achievementId: achievementIdByCode.club_open,
        awardedAt: daysFromNow(-450), // осень 2025/26
      },
      {
        userId: user.id,
        achievementId: achievementIdByCode.activity_first_finish,
        awardedAt: daysFromNow(-440), // осень 2025/26
      },
      {
        userId: user.id,
        achievementId: achievementIdByCode.activity_first_podium,
        awardedAt: daysFromNow(-425), // осень 2025/26
      },
      // Мария (капитан, Золотой лев, lifetime 2900): весна 2026 — сезонные
      // кубок+значок и вклад в клуб (июль — в счёте весеннего семестра),
      // осень 2026/27 — первая победа и второй вклад (организует лиги).
      {
        userId: captain.id,
        achievementId: achievementIdByCode.club_open,
        awardedAt: daysFromNow(-400),
      },
      {
        userId: captain.id,
        achievementId: achievementIdByCode.activity_first_finish,
        awardedAt: daysFromNow(-390),
      },
      {
        userId: captain.id,
        achievementId: achievementIdByCode.season_series,
        seasonId: seasonIds.spring2026,
        awardedTarget: 6, // порог на момент выдачи (осень 6 / весна 8)
        awardedAt: daysFromNow(-200), // весна 2026
      },
      {
        userId: captain.id,
        achievementId: achievementIdByCode.season_champion,
        seasonId: seasonIds.spring2026,
        awardedTarget: 1,
        awardedAt: daysFromNow(-190), // весна 2026
      },
      {
        userId: captain.id,
        achievementId: achievementIdByCode.season_contribution,
        seasonId: seasonIds.spring2026, // июль = весенний семестр
        awardedAt: daysFromNow(-135), // весна 2026 (конец июля)
      },
      {
        userId: captain.id,
        achievementId: achievementIdByCode.activity_first_win,
        awardedAt: daysFromNow(-25), // осень 2026/27
      },
      {
        userId: captain.id,
        achievementId: achievementIdByCode.season_contribution,
        seasonId: seasonIds.autumn2026, // вручную — порога нет (NULL)
        awardedAt: daysFromNow(-20), // осень 2026/27: организует ночные лиги
      },
      // Дмитрий (болельщик)
      {
        userId: fan.id,
        achievementId: achievementIdByCode.club_open,
        awardedAt: daysFromNow(-200),
      },
    ],
  });
  console.log(
    "  ✓ полка трофеев: каталог 12 предметов, выдано 11 (пожизненные + сезонные по FK Season с порогом-снапшотом; вклад в клуб — раз в сезон) + автосинхронизация при первом входе",
  );

  /* ─── 13. Этап 7: новости (D1) — блок в «Мероприятиях» ─────────────── */
  await prisma.newsPost.createMany({
    data: [
      {
        title: "Открыт приём заявок на Межфакультетский кубок по футболу",
        slug: "kubok-futbol-priem-zayavok",
        excerpt:
          "Сборные факультетов собираются на традиционный турнир 11×11 — регистрация команд до конца недели.",
        body: "Капитаны факультетских сборных, время выйти на поле: приём заявок на Межфакультетский кубок по футболу открыт. Формат традиционный — 11×11, групповой этап и плей-офф. Регистрируйте команду через страницу мероприятия, состав — от 11 человек. Баллы участника начисляются всем заявленным, болельщики тоже в зачёте.",
        status: "published",
        publishedAt: daysFromNow(-6),
        authorId: admin.id,
        pinned: true,
        createdAt: daysFromNow(-6),
      },
      {
        title: "Итоги лыжного кросса «Политехник»",
        slug: "itogi-lyzhnogo-krossa",
        excerpt:
          "Три сотни участников, две дистанции и общий финиш в лесопарке — подводим результаты кросса.",
        body: "В минувшие выходные университетский лесопарк принял массовый лыжный кросс: дистанции 3 и 5 км свободным стилем, масс-старт по возрастным группам. Всем финишировавшим зачтены баллы участника; победители возрастных групп получили призовые баллы и места на полке трофеев. Спасибо волонтёрам и проложившим трассу!",
        status: "published",
        publishedAt: daysFromNow(-23),
        authorId: admin.id,
        createdAt: daysFromNow(-23),
      },
      {
        title: "Новинки в клубном магазине: осенняя коллекция мерча",
        slug: "novinki-magazin-osen",
        excerpt:
          "Черновик: готовим анонс новой линейки худи и футболок с вышивкой.",
        body: "В ближайшие недели в магазин вернётся худи «Сибирские львы» всех размеров S–XXL и лимитированная партия футболок. Анонс выйдет, когда поставка придёт на склад спортклуба.",
        status: "draft",
        authorId: admin.id,
        createdAt: daysFromNow(-1),
      },
    ],
  });
  console.log("  ✓ новости: 3 (2 опубликованы, 1 закреплена, 1 черновик)");

  console.log("✅ Готово. Dev-login аккаунты:");
  console.log(
    "   user@tpu.ru / user123 · captain@tpu.ru / captain123 · fan@tpu.ru / fan123",
  );
  console.log(
    "   admin@tpu.ru / пароль из ADMIN_SEED_PASSWORD (dev-дефолт admin123) · pf@tpu.ru / pf123 · member123 (Алексей/Ольга) · pending123 (Игорь/Анна)",
  );
}

main()
  .catch((e) => {
    console.error("❌", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
