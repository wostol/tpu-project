import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcrypt";

const prisma = new PrismaClient();

/**
 * ПОЛНЫЙ СИД — все данные приложения «Сибирские львы».
 *
 * Покрывает ВСЕ модели Prisma-схемы:
 *   EventType, Role, OrderStatus, ScoringRule, Level,
 *   ShopCategory, ShopItem, User, Event, EventRegistration,
 *   Team, TeamMember, Order, OrderItem, PointsHistory,
 *   Notification, LevelHistory, AwardedPrize, AuditLog.
 *
 * Даты мероприятий — ОТНОСИТЕЛЬНО текущего момента (未来/прошедшие),
 * чтобы «Будущие»/«Прошедшие» вкладки афиши всегда были живыми.
 *
 * DEV-LOGIN (страница /dev-login, POST /api/auth/test-login):
 *   user@tpu.ru     / user123      — участник, 680 баллов, Серебряный лев
 *   captain@tpu.ru  / captain123   — капитан команды, 2750 баллов, Золотой лев
 *   fan@tpu.ru      / fan123       — болельщик, 40 баллов
 *   admin@tpu.ru    / admin123     — администратор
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

const ORDER_STATUSES = [
  { code: "pending", name: "Ожидает оплаты", sortOrder: 1 },
  { code: "processing", name: "В обработке", sortOrder: 2 },
  { code: "preparing", name: "Готовится", sortOrder: 3 },
  { code: "ready", name: "Готов к выдаче", sortOrder: 4 },
  { code: "picked_up", name: "Выдан", sortOrder: 5 },
  { code: "completed", name: "Завершён", sortOrder: 6 },
  { code: "cancelled", name: "Отменён", sortOrder: 7 },
  { code: "refunded", name: "Возврат оформлен", sortOrder: 8 },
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
  // ── Сезонные: сгорают с концом семестра, выдача — с кодом семестра. ──
  {
    code: "season_champion",
    title: "Чемпион сезона",
    description:
      "Лучший по очкам зачёта семестра. Кубок вручается по итогам сезона.",
    category: "activity",
    icon: "Trophy",
    color: "#003466",
    sortOrder: 10,
    rule: "MANUAL",
    ruleParam: 0,
    form: "cup",
    tagline: "Лучший зачёт сезона",
    seasonal: true,
  },
  {
    code: "season_series_6",
    title: "Серия: 6 стартов в сезоне",
    description:
      "Сделай шесть стартов за один семестр — значок сгорит с концом сезона.",
    category: "activity",
    icon: "Calendar",
    color: "#c07a00",
    sortOrder: 11,
    rule: "SEASON_ATTENDED",
    ruleParam: 6,
    form: "badge",
    tagline: "Шесть стартов за семестр",
    seasonal: true,
  },
  {
    code: "season_grit",
    title: "Волевой приз",
    description:
      "Займи призовое место в старте, следующем за проигранным, — награда за характер.",
    category: "activity",
    icon: "Medal",
    color: "#c07a00",
    sortOrder: 12,
    rule: "MANUAL",
    ruleParam: 0,
    form: "medal",
    tagline: "Возврат на подиум",
    seasonal: true,
  },
];

async function main(): Promise<void> {
  console.log("🌱 Полный сид всех данных «Сибирские львы»...");

  /* ─── 0. Очистка (в порядке FK) ──────────────────────────────────────── */
  await prisma.auditLog.deleteMany();
  await prisma.awardedPrize.deleteMany();
  await prisma.levelHistory.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.pointsHistory.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.eventRegistration.deleteMany();
  await prisma.teamMember.deleteMany();
  await prisma.team.deleteMany();
  await prisma.event.deleteMany();
  await prisma.eventStatus.deleteMany();
  await prisma.shopItem.deleteMany();
  await prisma.shopCategory.deleteMany();
  await prisma.user.deleteMany();
  await prisma.level.deleteMany();
  await prisma.scoringRule.deleteMany();
  await prisma.orderStatus.deleteMany();
  // B-031: витрина достижений (в порядке FK: выдачи → ачивки → категории).
  await prisma.userAchievement.deleteMany();
  await prisma.achievement.deleteMany();
  await prisma.achievementCategory.deleteMany();
  await prisma.eventType.deleteMany();
  await prisma.role.deleteMany();

  /* ─── 1. Справочники ─────────────────────────────────────────────────── */
  await prisma.orderStatus.createMany({ data: ORDER_STATUSES });
  const st = {
    pending: await prisma.orderStatus.findUniqueOrThrow({
      where: { code: "pending" },
    }),
    processing: await prisma.orderStatus.findUniqueOrThrow({
      where: { code: "processing" },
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

  const shopItems = await Promise.all([
    prisma.shopItem.create({
      data: {
        name: "Худи «Сибирские львы»",
        description: "Тёплая толстовка с вышивкой",
        image: "/uploads/shop/hoodie.webp",
        price: 2500,
        points: 100,
        stock: 50,
        categoryId: merch.id,
      },
    }),
    prisma.shopItem.create({
      data: {
        name: "Футболка «Политехник»",
        description: "Хлопок, чёрная",
        image: "/uploads/shop/shirt.webp",
        price: 1200,
        points: 50,
        stock: 100,
        categoryId: merch.id,
      },
    }),
    prisma.shopItem.create({
      data: {
        name: "Кепка с логотипом",
        description: "Размер регулируется",
        image: "/uploads/shop/cap.webp",
        price: 800,
        points: 30,
        stock: 40,
        categoryId: accessories.id,
      },
    }),
    prisma.shopItem.create({
      data: {
        name: "Кружка «Львы»",
        description: "Фирменная кружка 350 мл",
        image: "/uploads/shop/mug.webp",
        price: 600,
        points: 20,
        stock: 60,
        categoryId: accessories.id,
      },
    }),
    prisma.shopItem.create({
      data: {
        name: "Бутылка спортивная",
        description: "0.75 л, металл",
        image: "/uploads/shop/bottle.webp",
        price: 500,
        points: 15,
        stock: 30,
        categoryId: accessories.id,
      },
    }),
    // B-021: услуги ФОЦ — скидка 10% «Платиновому льву» (FA.02.01)
    prisma.shopItem.create({
      data: {
        name: "Абонемент в бассейн (10 посещений)",
        description: "Услуга физкультурно-оздоровительного центра",
        image: "/uploads/shop/pool.webp",
        price: 1500,
        points: 150,
        stock: 999,
        categoryId: foc.id,
      },
    }),
    prisma.shopItem.create({
      data: {
        name: "Абонемент в тренажёрный зал (месяц)",
        description: "Услуга физкультурно-оздоровительного центра",
        image: "/uploads/shop/gym.webp",
        price: 2000,
        points: 200,
        stock: 999,
        categoryId: foc.id,
      },
    }),
  ]);
  console.log(
    `  ✓ магазин: ${shopItems.length} товаров в 3 категориях (merch/foc_services/accessories)`,
  );

  /* ─── 3. Пользователи (B-012: UUID; пароли — для dev-login) ──────────── */
  const pwd = {
    user: await bcrypt.hash("user123", 10),
    captain: await bcrypt.hash("captain123", 10),
    fan: await bcrypt.hash("fan123", 10),
    admin: await bcrypt.hash("admin123", 10),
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
      lifetimePoints: 1450, // уровень (Серебряный лев) — не тратится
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
      category: "Футбол",
      statusId: statusIds.published,
      startDate: daysFromNow(7, 15),
      endDate: daysFromNow(7, 18),
      registrationDeadline: daysFromNow(5, 23, 59),
      participantPoints: 150,
      fanPoints: 30,
      maxParticipants: 200,
      price: 0,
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
      category: "Баскетбол",
      statusId: statusIds.published,
      startDate: daysFromNow(14, 12),
      endDate: daysFromNow(14, 16),
      registrationDeadline: daysFromNow(12, 23, 59),
      participantPoints: 100,
      fanPoints: 25,
      maxParticipants: 80,
      price: 0,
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
      category: "Волейбол",
      statusId: statusIds.published,
      startDate: daysFromNow(3, 19),
      endDate: daysFromNow(3, 22),
      registrationDeadline: daysFromNow(1, 23, 59),
      participantPoints: 120,
      fanPoints: 40,
      maxParticipants: 100,
      price: 0,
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
      category: "Плавание",
      statusId: statusIds.published,
      startDate: daysFromNow(30, 10),
      endDate: daysFromNow(30, 14),
      registrationDeadline: daysFromNow(27, 23, 59),
      participantPoints: 200,
      fanPoints: 15,
      maxParticipants: 60,
      price: 0,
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
      category: "Настольный теннис",
      statusId: statusIds.published,
      startDate: daysFromNow(-10, 14),
      endDate: daysFromNow(-10, 18),
      registrationDeadline: daysFromNow(-12, 23, 59),
      participantPoints: 60,
      fanPoints: 10,
      maxParticipants: 64,
      price: 0,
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
      category: "Лыжи",
      statusId: statusIds.published,
      startDate: daysFromNow(-25, 11),
      endDate: daysFromNow(-25, 14),
      registrationDeadline: daysFromNow(-27, 23, 59),
      participantPoints: 50,
      fanPoints: 10,
      maxParticipants: 300,
      price: 0,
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
      category: "Олимпиада",
      statusId: statusIds.completed,
      startDate: daysFromNow(-45, 10),
      endDate: daysFromNow(-45, 13),
      registrationDeadline: daysFromNow(-47, 23, 59),
      participantPoints: 10,
      fanPoints: 0,
      maxParticipants: 120,
      price: 0,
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
      category: "Конференция",
      statusId: statusIds.completed,
      startDate: daysFromNow(-18, 12),
      endDate: daysFromNow(-18, 17),
      registrationDeadline: daysFromNow(-21, 23, 59),
      participantPoints: 15,
      fanPoints: 0,
      maxParticipants: 80,
      price: 0,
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
    "  ✓ регистрации: 11 (участник/болельщик/капитан + 4 с отметкой присутствия, из них 2 учебных)",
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
          { userId: captain.id, status: "approved" },
          { userId: alexey.id, status: "approved" },
          { userId: olga.id, status: "approved" },
          { userId: igor.id, status: "pending" },
          { userId: anna.id, status: "rejected" },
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
          { userId: user.id, status: "approved" },
          { userId: fan.id, status: "pending" },
        ],
      },
    },
  });
  console.log(
    `  ✓ команды: «${barss.name}» (5 членов: 3 approved, 1 pending, 1 rejected), «${tomichi.name}» (капитан + заявка pending)`,
  );

  /* ─── 7. Заказы (B-020: через справочник статусов) ──────────────────── */
  // История Ивана: завершённый заказ
  await prisma.order.create({
    data: {
      userId: user.id,
      totalPoints: 90,
      statusId: st.completed.id,
      createdAt: daysFromNow(-40),
      items: {
        create: [
          {
            productId: shopItems[1].id,
            name: shopItems[1].name,
            image: shopItems[1].image ?? "",
            points: shopItems[1].points,
            quantity: 1,
            linePoints: 50,
          },
          {
            productId: shopItems[3].id,
            name: shopItems[3].name,
            image: shopItems[3].image ?? "",
            points: shopItems[3].points,
            quantity: 2,
            linePoints: 40,
          },
        ],
      },
    },
  });
  // Готов к выдаче — «Заказ готов, ждём в спортклубе»
  await prisma.order.create({
    data: {
      userId: user.id,
      totalPoints: 30,
      statusId: st.ready.id,
      createdAt: daysFromNow(-3),
      items: {
        create: [
          {
            productId: shopItems[2].id,
            name: shopItems[2].name,
            image: shopItems[2].image ?? "",
            points: shopItems[2].points,
            quantity: 1,
            linePoints: 30,
          },
        ],
      },
    },
  });
  // Свежий pending — демо state machine (оплатить/отменить)
  await prisma.order.create({
    data: {
      userId: user.id,
      totalPoints: 15,
      statusId: st.pending.id,
      createdAt: daysFromNow(-1),
      items: {
        create: [
          {
            productId: shopItems[4].id,
            name: shopItems[4].name,
            image: shopItems[4].image ?? "",
            points: shopItems[4].points,
            quantity: 1,
            linePoints: 15,
          },
        ],
      },
    },
  });
  // Мария: заказ в обработке
  await prisma.order.create({
    data: {
      userId: captain.id,
      totalPoints: 100,
      statusId: st.processing.id,
      createdAt: daysFromNow(-2),
      items: {
        create: [
          {
            productId: shopItems[0].id,
            name: shopItems[0].name,
            image: shopItems[0].image ?? "",
            points: shopItems[0].points,
            quantity: 1,
            linePoints: 100,
          },
        ],
      },
    },
  });
  console.log(
    "  ✓ заказы: 4 (completed/ready/pending у Ивана, processing у Марии)",
  );

  /* ─── 8. История баллов (B-022: entryType) ──────────────────────────── */
  await prisma.pointsHistory.createMany({
    data: [
      // Иван: заработал 1450 (lifetime), потратил 770 → остаток 680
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
        points: 800,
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
        points: -50,
        reason: "Покупка: Футболка «Политехник»",
        entryType: "purchase",
        createdAt: daysFromNow(-40),
      },
      {
        userId: user.id,
        points: -40,
        reason: "Покупка: Кружка «Львы» ×2",
        entryType: "purchase",
        createdAt: daysFromNow(-40),
      },
      {
        userId: user.id,
        points: -30,
        reason: "Покупка: Кепка с логотипом",
        entryType: "purchase",
        createdAt: daysFromNow(-3),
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
        points: -100,
        reason: "Покупка: Худи «Сибирские львы»",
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
      // Иван
      {
        userId: user.id,
        title: "Регистрация подтверждена",
        message:
          "Вы записаны участником на «Межфакультетский кубок по футболу». Не забудьте форму!",
        type: "event_registration",
        createdAt: daysFromNow(-5),
      },
      {
        userId: user.id,
        title: "Вы назначены капитаном",
        message:
          "Команда «Томичи» на стритбольный марафон создана. Ждите заявок от участников.",
        type: "success",
        createdAt: daysFromNow(-4),
      },
      {
        userId: user.id,
        title: "Новая заявка в команду",
        message:
          "Дмитрий Сидоров подал заявку на вступление в «Томичи». Рассмотрите её на странице мероприятия.",
        type: "team_request",
        createdAt: daysFromNow(-2),
      },
      {
        userId: user.id,
        title: "Заказ готов к выдаче",
        message:
          "Ваш заказ (Кепка с логотипом) готов. Ждём вас в спортклубе, корпус 10.",
        type: "order_status",
        createdAt: daysFromNow(-1),
      },
      {
        userId: user.id,
        title: "Баллы начислены",
        message:
          "Начислено 40 баллов за призовое место в «Турнир по настольному теннису».",
        type: "points_earned",
        createdAt: daysFromNow(-10),
      },
      {
        userId: user.id,
        title: "Напоминание о мероприятии",
        message:
          "«Ночная лига волейбола» уже через 3 дня — команда «Снежные барсы» ждёт вас в составе!",
        type: "event_reminder",
        createdAt: daysFromNow(-1),
      },
      // Мария
      {
        userId: captain.id,
        title: "Новая заявка в команду",
        message:
          "Игорь Волков подал заявку в «Снежные барсы». Рассмотрите её на странице мероприятия.",
        type: "team_request",
        createdAt: daysFromNow(-2),
      },
      {
        userId: captain.id,
        title: "Заказ в обработке",
        message: "Ваш заказ (Худи «Сибирские львы») передан на комплектацию.",
        type: "order_status",
        createdAt: daysFromNow(-2),
        isRead: true,
      },
      {
        userId: captain.id,
        title: "Баллы начислены",
        message: "Начислено 40 баллов за победу в «Лыжный кросс Политехник».",
        type: "points_earned",
        createdAt: daysFromNow(-25),
      },
      // Дмитрий
      {
        userId: fan.id,
        title: "Заявка отправлена",
        message:
          "Ваша заявка в команду «Томичи» отправлена капитану. Ожидайте решения.",
        type: "team_request",
        createdAt: daysFromNow(-2),
      },
      {
        userId: fan.id,
        title: "Регистрация подтверждена",
        message:
          "Вы записаны болельщиком на «Межфакультетский кубок по футболу».",
        type: "event_registration",
        createdAt: daysFromNow(-5),
      },
    ],
  });
  console.log(
    "  ✓ уведомлений: 11 (заявки в команды, заказы, баллы, напоминания)",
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
  // Выдачи демо-аккаунтов: пожизненные — просто дата; сезонные — с кодом
  // семестра (semester = 'autumn_2025' | 'spring_2026', см. shared/
  // semester.ts: июль и август входят в весенний семестр, летнего кода
  // больше нет; легаси-строки summer_* читаются как весна).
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
      // кубок+значок и волевой приз (июль — в счёте весеннего семестра),
      // осень 2026/27 — первая победа.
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
        achievementId: achievementIdByCode.season_series_6,
        semester: "spring_2026",
        awardedAt: daysFromNow(-200), // весна 2026
      },
      {
        userId: captain.id,
        achievementId: achievementIdByCode.season_champion,
        semester: "spring_2026",
        awardedAt: daysFromNow(-190), // весна 2026
      },
      {
        userId: captain.id,
        achievementId: achievementIdByCode.season_grit,
        semester: "spring_2026", // июль = весенний семестр
        awardedAt: daysFromNow(-135), // весна 2026 (конец июля)
      },
      {
        userId: captain.id,
        achievementId: achievementIdByCode.activity_first_win,
        awardedAt: daysFromNow(-25), // осень 2026/27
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
    "  ✓ полка трофеев: каталог 12 предметов, выдано 10 (пожизненные + сезонные с семестром) + автосинхронизация при первом входе",
  );

  console.log("✅ Готово. Dev-login аккаунты:");
  console.log(
    "   user@tpu.ru / user123 · captain@tpu.ru / captain123 · fan@tpu.ru / fan123",
  );
  console.log(
    "   admin@tpu.ru / admin123 · pf@tpu.ru / pf123 · member123 (Алексей/Ольга) · pending123 (Игорь/Анна)",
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
