// Общие утилиты для вкладок профиля (Обзор, Баллы, Заказы).
// Раньше похожие функции дублировались в PointsHistory.jsx и OrdersTab.jsx —
// теперь здесь единый источник правды.

// Категория операции. В таблице PointsHistory есть поле entryType
// (points | purchase | phys_ed_bonus) — записи phys_ed_bonus это
// дублирование баллов в зачёт по физкультуре: они НЕ меняют баланс
// баллов клуба (totalPoints), поэтому считаются отдельно от прихода.
// Для старых записей без entryType категория определяется по reason,
// а приход/расход — по знаку points.
export const PHYS_ED_ENTRY = "phys_ed_bonus";

export const isPhysEdEntry = (item) => item?.entryType === PHYS_ED_ENTRY;

export const getTypeMeta = (reason, points, entryType) => {
  if (entryType === PHYS_ED_ENTRY) {
    return { label: "Бонус физ-ре", role: "physed" };
  }
  const isPositive = points > 0;
  const r = (reason || "").toLowerCase();

  if (r.startsWith("покупка")) {
    return { label: "Покупка в магазине", role: "expense" };
  }
  if (r.includes("возврат")) {
    return { label: "Возврат средств", role: "income" };
  }
  if (
    r.includes("побед") ||
    r.includes("1 место") ||
    r.includes("первое место")
  ) {
    return { label: "Победа", role: "income" };
  }
  if (r.includes("приз") || r.includes("2 место") || r.includes("3 место")) {
    return { label: "Награда", role: "income" };
  }
  if (r.includes("бонус")) {
    return { label: "Бонус", role: "income" };
  }
  if (r.includes("капитан")) {
    return { label: "Капитанство", role: "income" };
  }
  if (r.includes("сборн")) {
    return { label: "Сборная ТПУ", role: "income" };
  }
  if (r.includes("номинац")) {
    return { label: "Номинация", role: "income" };
  }
  if (
    r.includes("регистрац") ||
    r.includes("посещен") ||
    r.includes("участ") ||
    r.includes("турнир") ||
    r.includes("мероприят")
  ) {
    return { label: "Мероприятие", role: "income" };
  }
  return {
    label: isPositive ? "Начисление" : "Списание",
    role: isPositive ? "income" : "expense",
  };
};

// «1 балл / 2 балла / 5 баллов / 11 баллов»
export const pluralizePoints = (n) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return "баллов";
  if (m10 === 1) return "балл";
  if (m10 >= 2 && m10 <= 4) return "балла";
  return "баллов";
};

// Бонус физ-ры может быть дробным (округление до 0,5): «34,5» / «1 240».
export const formatBonus = (n) =>
  Number(n).toLocaleString("ru-RU", { maximumFractionDigits: 1 });

// Дата операции: «05» + «мая 2026» + «14:30»
export const formatDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { day: "--", month: "", time: "" };
  return {
    day: d.getDate().toString().padStart(2, "0"),
    month: d.toLocaleString("ru-RU", { month: "short", year: "numeric" }),
    time: d.toLocaleTimeString("ru-RU", {
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
};

// Дата мероприятия: «15 мая, 15:00» (+ год, если не текущий)
export const formatEventDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const date = d.toLocaleString("ru-RU", {
    day: "numeric",
    month: "long",
  });
  const time = d.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const year = d.getFullYear();
  const nowYear = new Date().getFullYear();
  return year !== nowYear ? `${date} ${year}, ${time}` : `${date}, ${time}`;
};

/*
 * Родительный падеж названия уровня — для строки
 * «700 баллов до Золотого льва»:
 *   «Золотой лев»           → «Золотого льва»
 *   «Медный лев»            → «Медного льва»
 *   «Платиновый лев»        → «Платинового льва»
 *   «Сибирский лев»         → «Сибирского льва»
 *   «Регистрация в клубе»   → «Регистрации в клубе»
 */
export const levelNameGenitive = (name) => {
  if (!name) return "следующего уровня";
  const n = String(name).trim();
  // Стартовый уровень Таблицы №2: «Регистрация в клубе» → «Регистрации в клубе»
  if (/^регистрация/i.test(n)) {
    return n.replace(/^регистрация/i, "Регистрации");
  }
  if (/львёнок$/i.test(n)) {
    const idx = n.search(/львёнок$/i);
    const head = n.slice(0, idx);
    const cap = head.length === 0;
    return head + (cap ? "Львёнка" : "львёнка");
  }
  // Твёрдые прилагательные: «Медный/Золотой лев» → «…ого льва»
  if (/ый лев$|ой лев$/i.test(n)) {
    return n.replace(/ый лев$|ой лев$/i, "ого льва");
  }
  // Мягкие прилагательные: «Сибирский лев» → «Сибирского льва»
  // (к/г/х/ж/ш/ч перед -ий дают «-ого», как сибирский → сибирского)
  if (/ий лев$/i.test(n)) {
    return n.replace(/ий лев$/i, "ого льва");
  }
  if (/ый$|ой$/i.test(n)) return n.replace(/ый$|ой$/i, "ого");
  if (/ний$/i.test(n)) return n.replace(/ний$/i, "него");
  if (/ая$/i.test(n)) return n.replace(/ая$/i, "ой");
  return `${n} (следующий уровень)`;
};

// Склонение для числительных: «осталось N баллов»
export const pointsToLevelText = (n, levelName) =>
  `${n} ${pluralizePoints(n)} до ${levelNameGenitive(levelName)}`;

const ROMAN_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

/*
 * Ступень уровня на лестнице по Таблице уровней программы:
 * «Регистрация в клубе» — стартовая ступень без цифры, дальше
 * римские цифры от V («Бронзовый лев») до I («Сибирский лев»).
 *
 * ВАЖНО: ступень считается по позиции уровня в списке, отсортированном
 * по minPoints, а НЕ по id из БД — id не гарантированно совпадает со
 * ступенью, из-за чего на «Обзоре» показывался «уровень 5».
 * Возвращает "" для стартового уровня (вне лестницы римских цифр)
 * или если список уровней ещё не загружен.
 */
export const getLevelTier = (level, allLevels) => {
  if (!level || level.id === undefined || level.id === null) return "";
  const sorted = [...(allLevels || [])]
    .filter((l) => Number.isFinite(l?.minPoints))
    .sort((a, b) => a.minPoints - b.minPoints);
  const idx = sorted.findIndex((l) => l.id === level.id);
  if (idx <= 0) return ""; // стартовый уровень «Регистрация в клубе»
  const value = sorted.length - idx;
  return ROMAN_NUMERALS[value - 1] || "";
};

/* ══════════════════════════════════════════════════════════════════
   Аудит вкладки «Баллы» (декабрь 2026): ленджер, кошельки, дельты.
   Всё, что ниже, — единая точка правды для PointsTab и PointsHistory:
   форматирование чисел/дат, бегущий баланс по ДВУМ кошелькам, парсеры
   reason-строк бэкенда, классификация строк ленджера и CSV-экспорт.
   ══════════════════════════════════════════════════════════════════ */

/* --- Формат участия для модалки «Детали операции» --------------------
 * Приоритет — точный контекст из связанной регистрации (живые
 * начисления после правки бэкенда): команда из TeamMember, капитанство,
 * сборная, болельщик. Для легаси-записей без связи — маркеры текста
 * reason; если и они не сработали — null (честно «неизвестно», без
 * выдумывания индивидуального участия). */
export const deriveParticipation = (item) => {
  if (item.relatedRegistrationId != null) {
    if (item.relatedRegistrationType === "fan") {
      return { label: "Болельщик", kind: "fan" };
    }
    if (item.relatedTeamName) {
      return item.relatedIsCaptain
        ? {
            label: `Команда «${item.relatedTeamName}» · вы капитан`,
            kind: "team",
          }
        : { label: `Команда «${item.relatedTeamName}»`, kind: "team" };
    }
    if (item.relatedIsUniversityTeam) {
      return { label: "Сборная ТПУ", kind: "team" };
    }
    if (item.relatedIsCaptain) {
      return { label: "Индивидуальное участие · капитан", kind: "solo" };
    }
    return { label: "Индивидуальное участие", kind: "solo" };
  }
  const r = (item.reason || "").toLowerCase();
  if (/болельщик/.test(r)) return { label: "Болельщик", kind: "fan" };
  if (/капитан/.test(r))
    return { label: "Командное участие · капитан", kind: "team" };
  if (/сборн/.test(r)) return { label: "Сборная ТПУ", kind: "team" };
  if (/команд|кубок|лиг[аи]|эстафет/.test(r))
    return { label: "Командное участие", kind: "team" };
  return null;
};

/* --- §3.3/P0: явный знак у дельты, минус — U+2212 (не дефис) -------- */
export const MINUS_SIGN = "\u2212";

export const formatPoints = (n) => Number(n).toLocaleString("ru-RU");

/** «+1 000» / «−1 100» / «0» — знак всегда явный, минус типографский. */
export const formatDelta = (n) => {
  const v = Number(n) || 0;
  if (v > 0) return `+${formatPoints(v)}`;
  if (v < 0) return `${MINUS_SIGN}${formatPoints(Math.abs(v))}`;
  return "0";
};

/* --- §6: бегущий баланс по двум кошелькам ---------------------------
 * Клубный поток (points | purchase | refund) сворачивается от
 * totalPoints; поток физ-ры (phys_ed_bonus) — от накопленного
 * physEdBonus. Раньше все записи смешивались в один обход, и бонус
 * физ-ры «сдвигал» клубный баланс строк — теперь потоки независимы.
 * items должны идти от свежих к старым (как отдаёт API). */
export const withRunningBalances = (items, totalPoints, physEdBonusTotal) => {
  let clubCum = 0;
  let physCum = 0;
  return (items || []).map((item) => {
    const isPhys = isPhysEdEntry(item);
    const balanceAfter = isPhys
      ? (Number(physEdBonusTotal) || 0) - physCum
      : (Number(totalPoints) || 0) - clubCum;
    if (isPhys) physCum += Number(item.points) || 0;
    else clubCum += Number(item.points) || 0;
    return { ...item, balanceAfter };
  });
};

/* --- §3.2/P0: полная дата дня + относительная метка ----------------- */

/** «пятница, 18 декабря 2026» — с годом, как требует аудит
 *  (Chrome Intl добавляет « г.» — убираем: в ленте год без суффикса). */
export const formatDayLabel = (date) =>
  date
    .toLocaleString("ru-RU", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    })
    .replace(/\s*г\.\s*$/, "");

const pluralizeDays = (n) => pluralizeRuLocal(n, "день", "дня", "дней");

const pluralizeRuLocal = (n, one, few, many) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
};

/** «сегодня» / «вчера» / «4 дня назад» — привязка к «сейчас»; дальше
 *  недели чип не показываем (метка перестаёт быть полезной). */
export const relativeDayLabel = (date, now = new Date()) => {
  const startOf = (d) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(date)) / 86400000);
  if (diffDays === 0) return "сегодня";
  if (diffDays === 1) return "вчера";
  if (diffDays > 1 && diffDays < 7)
    return `${diffDays} ${pluralizeDays(diffDays)} назад`;
  return null;
};

/** Ключ месяца «2026-12» для группировки и фильтра. */
export const monthKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

/** «декабрь 2026» — подпись месяца для фильтра и разделителя. */
export const monthKeyToLabel = (value) => {
  if (!value || value === "all" || value === "semester") return "";
  const [y, m] = value.split("-");
  const d = new Date(Number(y), Number(m) - 1, 1);
  if (Number.isNaN(d.getTime())) return "";
  return d
    .toLocaleString("ru-RU", { month: "long", year: "numeric" })
    .replace(/\s*г\.\s*$/, "");
};

/* --- §6: пресет «Семестр» (клиентская аппроксимация границ) ---------
 * Точные даты семестра знает только бэкенд (shared/semester.ts); на
 * фронте достаточно рабочей границы: осенний ≈ 1 сентября — 31 января,
 * весенний ≈ 1 февраля — 31 августа. Подпись берём из /profile/me
 * (semesterLabel), чтобы не дублировать коды учебных годов. */
export const semesterRange = (now = new Date()) => {
  const y = now.getFullYear();
  const m = now.getMonth(); // 0-based
  if (m >= 8) return { from: new Date(y, 8, 1), to: new Date(y + 1, 1, 31) };
  if (m === 0) return { from: new Date(y - 1, 8, 1), to: new Date(y, 1, 31) };
  return { from: new Date(y, 1, 1), to: new Date(y, 7, 31) };
};

/* --- Парсеры reason-строк бэкенда ------------------------------------
 * Форматы зафиксированы кодом:
 *   purchase:  «Заказ TPU-2026-0004»           (order-lifecycle)
 *   refund:    «Возврат по заказу TPU-2026-0004»
 *   points:    ««Кубок декана»: 1000 за 1 место + бонусы 130» (scoring)
 *   phys_ed:   ««Кубок декана»: … → +143 бонус физ-ра»        (mark-attendance)
 */

export const ORDER_NUMBER_RE = /TPU-\d{4}-\d{4}/i;

export const parseOrderNumber = (reason) => {
  const m = ORDER_NUMBER_RE.exec(reason || "");
  return m ? m[0].toUpperCase() : null;
};

export const parseEventReason = (reason) => {
  const m =
    /^«(.+?)»:\s*(-?\d+)\s*за\s*(.+?)(?:\s*\+\s*бонусы\s*(-?\d+))?$/.exec(
      (reason || "").trim(),
    );
  if (!m) return null;
  return {
    eventTitle: m[1].trim(),
    base: Number(m[2]),
    result: m[3].trim(),
    bonus: m[4] ? Number(m[4]) : 0,
  };
};

/* Модалка «Детали операции» (аудит профиля): легаси/сид-форматы начислений,
 * которые раньше попадали в «generic» и не раскрывались вовсе —
 *   «Приз: «Кубок» (2 место)» · «Победа: лига общежития» ·
 *   «Участие: «Зарядка со львом»» · «Болельщик: «Лига»» ·
 *   «Капитанский бонус: 3 события с командой» · «Сезон …».
 * Возвращает eventTitle/result/mark, если формат опознан, иначе null. */
const AWARD_LABELS =
  /^(приз|победа|участие|болельщик|капитанский бонус|сезон|номинация)/i;

export const parseAwardReason = (reason) => {
  const raw = (reason || "").trim();
  if (!raw) return null;
  // «Сезон «Сибирских львов» — активное участие»: без двоеточия.
  const season = /^сезон\b(.*)$/i.exec(raw);
  if (season) {
    return {
      eventTitle: raw,
      mark: null,
      result: "сезон",
      place: null,
      isPlace: false,
      isCaptainBonus: false,
      isSeason: true,
    };
  }
  const m = /^([^:]{3,40}?):\s*(.+)$/.exec(raw);
  if (!m || !AWARD_LABELS.test(m[1].trim())) return null;
  const label = m[1].trim().toLowerCase();
  const rest = m[2].trim();
  // Название события: «в кавычках» или текст до скобки-места/конца.
  const quoted = /^«(.+?)»/.exec(rest);
  const paren = /\(([^()]*)\)\s*$/.exec(rest);
  let eventTitle = null;
  let mark = null;
  if (quoted) {
    eventTitle = quoted[1].trim();
    // Скобки после названия: «(2 место)», «(top/winner)», «(прошлый сезон)».
    if (paren && !paren[1].includes(quoted[1])) mark = paren[1].trim();
  } else {
    // «Победа: мини-футбольная лига общежития» — событие без кавычек.
    eventTitle = (paren ? rest.slice(0, paren.index).trim() : rest).trim();
  }
  const result =
    label === "победа"
      ? "победа"
      : label === "участие"
        ? "участие"
        : label === "болельщик"
          ? "болельщик"
          : label;
  const place = /([123])\s*мест/i.exec(paren?.[1] ?? "");
  return {
    eventTitle: eventTitle || null,
    mark,
    result,
    place: place ? Number(place[1]) : null,
    isPlace:
      label === "приз" || label === "победа" || /мест/i.test(paren?.[1] ?? ""),
    isCaptainBonus: label === "капитанский бонус",
    isSeason: label === "сезон",
  };
};

export const parsePhysEdReason = (reason) => {
  // Live-формат: «… → +13.5 бонус физ-ра» (бонус может быть дробным).
  const m = /^(.*?)\s*→\s*\+([\d.]+)\s*бонус физ-ра$/.exec(
    (reason || "").trim(),
  );
  if (m) return { parent: m[1].trim(), bonus: Number(m[2]), coef: null };
  // Сид/легаси: ««Кубок»: дублирование в физ-ру» — без суммы.
  const s = /^«(.+?)»:\s*(.+?)$/.exec((reason || "").trim());
  if (s) {
    const coefMatch = /(\d+(?:[.,]\d+)?)\s*%/.exec(s[2]);
    return {
      parent: s[1],
      bonus: null,
      coef: coefMatch ? Number(coefMatch[1].replace(",", ".")) : null,
    };
  }
  return null;
};

/** result из scoring: «participation» — машинный фолбэк, остальное
 *  («1 место», «победа»…) уже человекочитаемое. */
export const resultToLabel = (result) => {
  const r = (result || "").toLowerCase();
  if (r === "participation" || r === "участие") return "участие";
  if (r === "win" || r === "victory") return "победа";
  return result || "";
};

/* --- Подписи статусов заказа для раскрытия «Покупка» ----------------
 *  Копия словаря OrdersTab.jsx (не импортируем вкладку во вкладку —
 *  слабая связность; при изменении статусов правим в двух местах). */
export const ORDER_STATUS_LABELS = {
  cart: "В корзине",
  pending: "Оформлен",
  processing: "В обработке",
  preparing: "Подготовка",
  ready: "Готов к выдаче",
  picked_up: "Получен",
  completed: "Завершён",
  cancelled: "Отменён",
  refunded: "Возмещён",
};

/* --- Классификация строки ленджера (§4–§5) ---------------------------
 * Возвращает всё, что нужно строке и раскрытию: тип, глиф, титул-
 * объект, подзаголовок-контекст, чипы, кошелёк, связь с заказом/
 * событием и breakdown. expandable/link решает компонент (правило
 * «двух новых фактов»). */
export const makeOrderResolver = (orders) => {
  const list = Array.isArray(orders) ? orders : [];
  const byId = new Map(list.map((o) => [Number(o.id), o]));
  const byNumber = new Map(
    list.map((o) => [(o.number || "").toUpperCase(), o]),
  );
  return (item) => {
    const direct = item?.relatedOrderId
      ? byId.get(Number(item.relatedOrderId))
      : undefined;
    if (direct) return direct;
    const num = parseOrderNumber(item?.reason);
    return (num ? byNumber.get(num) : undefined) ?? null;
  };
};

export const classifyEntry = (item, resolveOrder) => {
  const points = Number(item.points) || 0;
  const reason = item.reason || "";
  const entryType = item.entryType || "points";
  const wallet = entryType === PHYS_ED_ENTRY ? "physed" : "club";

  // Физ-ра: «… → +143 бонус физ-ра» (live) или ««Кубок»: дублирование …» (сид)
  if (entryType === PHYS_ED_ENTRY) {
    const parsed = parsePhysEdReason(reason);
    const parentEvent = parsed ? parseEventReason(parsed.parent) : null;
    // База для коэффициента — полная сумма родительской операции
    // (база + бонусы), как в PhysEdBonusHandler.computeBonus.
    const physBase = parentEvent
      ? (parentEvent.base || 0) + (parentEvent.bonus || 0)
      : null;
    const bonusValue = parsed?.bonus ?? points;
    return {
      kind: "physed",
      icon: "activity",
      wallet,
      title: "Бонус зачёта физ-ры",
      subtitle: parentEvent
        ? parentEvent.eventTitle
        : parsed
          ? parsed.parent
          : "зачёт по физической культуре",
      chips: [{ label: "Физ-ра", tone: "identity" }],
      order: null,
      orderLink: null,
      eventId: item.relatedEventId ?? null,
      eventTitle: parentEvent
        ? parentEvent.eventTitle
        : parsed?.parent != null
          ? parsed.parent
          : null,
      breakdown: null,
      physBonus: bonusValue,
      physBase,
      physCoef: parsed?.coef ?? null,
      physParent: parsed ? parsed.parent : null,
      participation: deriveParticipation(item),
    };
  }

  // Покупка / возврат: «Заказ TPU-…» / «Возврат по заказу TPU-…»
  if (entryType === "purchase" || entryType === "refund") {
    const order = resolveOrder ? resolveOrder(item) : null;
    const num = parseOrderNumber(reason);
    const isRefund = entryType === "refund";
    const extra = order ? Math.max(Number(order.itemsCount) - 1, 0) : 0;
    const title = isRefund
      ? "Возврат баллов"
      : order
        ? extra > 0
          ? `${order.coverName || "Покупка"} +${extra}`
          : order.coverName || "Покупка"
        : num || "Покупка в магазине";
    const chips = [{ label: isRefund ? "Возврат" : "Покупка", tone: "well" }];
    if (order && ORDER_STATUS_LABELS[order.status]) {
      chips.push({ label: ORDER_STATUS_LABELS[order.status], tone: "muted" });
    }
    return {
      kind: isRefund ? "refund" : "purchase",
      icon: isRefund ? "undo" : "cart",
      wallet,
      title,
      subtitle: num ? `заказ ${num} · магазин` : "магазин",
      chips,
      order: order || null,
      orderLink: order ? Number(order.id) : (item.relatedOrderId ?? null),
      eventId: null,
      eventTitle: null,
      breakdown: null,
    };
  }

  // Начисление за мероприятие (live-скоринг): ««Событие»: 1000 за 1 место + бонусы 130»
  const ev = parseEventReason(reason);
  if (ev) {
    const resultLabel = resultToLabel(ev.result);
    const isPlace = /место|побед/i.test(ev.result || "");
    const isCaptain = /капитан/i.test(reason);
    const breakdown = [];
    if (Number.isFinite(ev.base)) {
      breakdown.push({ label: "база", points: ev.base });
    }
    if (ev.bonus > 0) breakdown.push({ label: "бонусы", points: ev.bonus });
    return {
      kind: "event",
      icon: isCaptain ? "cap" : isPlace ? "trophy" : "whistle",
      wallet,
      title: ev.eventTitle,
      subtitle: `мероприятие · ${resultLabel || "начисление"}`,
      chips: [{ label: isPlace ? "Награда" : "Мероприятие", tone: "well" }],
      order: null,
      orderLink: null,
      eventId: item.relatedEventId ?? null,
      eventTitle: ev.eventTitle,
      breakdown: breakdown.length > 0 ? breakdown : null,
      resultLabel,
      participation: deriveParticipation(item),
    };
  }

  // Легаси/сид-начисления: «Приз: «Кубок» (2 место)», «Победа: …», «Участие: …» —
  // раньше падали в «generic» и не раскрывались вовсе (пожелание владельца).
  const award = parseAwardReason(reason);
  if (award && points > 0) {
    const resultLabel = resultToLabel(
      award.mark && /мест/i.test(award.mark)
        ? `${award.place} место`
        : award.result,
    );
    return {
      kind: "event",
      icon: award.isCaptainBonus
        ? "cap"
        : award.isPlace
          ? "trophy"
          : award.result === "болельщик"
            ? "whistle"
            : "medal",
      wallet,
      title: award.eventTitle || reason,
      subtitle: `мероприятие · ${resultLabel}`,
      chips: [
        {
          label: award.isPlace
            ? "Награда"
            : award.result === "болельщик"
              ? "Болельщик"
              : "Мероприятие",
          tone: "well",
        },
      ],
      order: null,
      orderLink: null,
      eventId: item.relatedEventId ?? null,
      eventTitle: award.eventTitle,
      breakdown: null,
      resultLabel,
      participation: deriveParticipation(item),
    };
  }

  // Прочее (ручные корректировки, призы, сборная…): титул = reason.
  const r = reason.toLowerCase();
  const icon = /капитан/.test(r)
    ? "cap"
    : /сборн/.test(r)
      ? "medal"
      : /номинац|приз/.test(r)
        ? "medal"
        : points > 0
          ? "star"
          : "receipt";
  return {
    kind: "generic",
    icon,
    wallet,
    title: reason || (points > 0 ? "Начисление" : "Операция"),
    subtitle: points > 0 ? "начисление" : "операция",
    chips: [],
    order: null,
    orderLink: null,
    eventId: item.relatedEventId ?? null,
    eventTitle: null,
    breakdown: null,
    participation: deriveParticipation(item),
  };
};

/* --- §6: единый предикат фильтрации (ленджер + CSV-экспорт) --------- */
export const matchEntry = (item, { filter, month, wallet, query }) => {
  const points = Number(item.points) || 0;
  if (filter === "income" && !(points > 0)) return false;
  if (filter === "expense" && !(points < 0)) return false;

  if (month && month !== "all") {
    const d = new Date(item.createdAt);
    if (Number.isNaN(d.getTime())) return false;
    if (month === "semester") {
      const { from, to } = semesterRange();
      const t = d.getTime();
      if (t < from.getTime() || t > to.getTime()) return false;
    } else if (monthKey(d) !== month) {
      return false;
    }
  }

  if (wallet === "club" && item.entryType === PHYS_ED_ENTRY) return false;
  if (wallet === "physed" && item.entryType !== PHYS_ED_ENTRY) return false;

  if (query) {
    const q = query.trim().toLowerCase();
    if (q) {
      const haystack = [
        item.reason,
        parseOrderNumber(item.reason),
        item.cls?.title,
        item.cls?.subtitle,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
  }
  return true;
};

/* --- §6/P2: CSV-экспорт (BOM + «;» — открывается в Excel РФ) -------- */
const csvEscape = (value) => {
  const s = String(value ?? "");
  return `"${s.replace(/"/g, '""')}"`;
};

export const buildPointsCsv = (rows) => {
  const header = [
    "№ операции",
    "Дата",
    "Время",
    "Тип",
    "Кошелёк",
    "Название",
    "Дельта",
    "Баланс после",
  ];
  const lines = [header.map(csvEscape).join(";")];
  for (const row of rows) {
    const d = new Date(row.createdAt);
    const date = Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("ru-RU");
    const time = Number.isNaN(d.getTime())
      ? ""
      : d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    const cls = row.cls || {};
    const typeLabel =
      cls.kind === "purchase"
        ? "Покупка"
        : cls.kind === "refund"
          ? "Возврат"
          : cls.kind === "physed"
            ? "Бонус физ-ры"
            : cls.kind === "event"
              ? "Мероприятие"
              : "Операция";
    lines.push(
      [
        row.id,
        date,
        time,
        typeLabel,
        cls.wallet === "physed" ? "Физ-ра" : "Клуб",
        cls.title || row.reason || "",
        row.points,
        row.balanceAfter,
      ]
        .map(csvEscape)
        .join(";"),
    );
  }
  // Дельта числом (ASCII-минус) — для сумм в Excel.
  return `\uFEFF${lines.join("\r\n")}`;
};
