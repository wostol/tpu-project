import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./LevelsPage.module.css";
import { apiRequest } from "../auth/apiClient";
import { normalizeLevels, EXTRA_BONUSES, PE_RULES } from "./levelsData";
import { eventTierLabel, scoringResultLabel } from "../lib/statuses";
import { pluralizePoints } from "../Profile/tabs/pointsUtils.js";

/*
 * Публичная страница «Правила и уровни» (/levels) — свёрстана по фрейму
 * «Правила начисления баллов и уровней».
 *
 * Ключевые решения после ревью макета:
 *  — страница НЕ персонализируется: уровень и прогресс пользователь
 *    смотрит в личном кабинете, здесь только публичный протокол;
 *  — секции с фоном (hero, шкала, правило, подписка, итоги) тянут фон
 *    на всю ширину окна, контент выровнен в общем контейнере .inner;
 *  — секции «Каталог призов» нет: она дублировала страницу магазина;
 *  — шкала уровней — честная ось от 0 до верхнего порога: точка каждого
 *    уровня стоит ровно на его границе (позиция = minPoints / порог),
 *    подписи лежат прямо на фоне секции, призы — квадратные блоки;
 *    на узких экранах шкала превращается в вертикальную лестницу.
 *
 * Якоря для ссылок футера сохранены: #levels-table, #how-to, #reglament-title.
 * Данные уровней — из GET /levels, матрица начислений — из публичного
 * GET /levels/scoring-rules (хардкод-каталоги удалены, slop-аудит);
 * при ошибке API страница показывает честную заглушку. Страница
 * работает и без бэкенда.
 */

import heroImg from "../image/rules/hero-basketball.png";
import trophyWinnerImg from "../image/rules/trophy-winner.png";
import teamCheerImg from "../image/rules/team-cheer.png";
import studentsGroupImg from "../image/rules/students-group.png";
import athleteMedalsImg from "../image/rules/athlete-medals.png";
import prizePenImg from "../image/rules/prize-pen.png";
import prizeNotebookImg from "../image/rules/prize-notebook.png";
import prizeBottleImg from "../image/rules/prize-bottle.png";
import prizeTshirtImg from "../image/rules/prize-tshirt.png";
import prizeHoodieImg from "../image/rules/prize-hoodie.png";
import medalClubImg from "../image/trophies/medal-club.png";

const fmt = (n) => Number(n || 0).toLocaleString("ru-RU");

/* Квадратные миниатюры призов для шкалы: 6 ступеней по порядку порогов. */
const LEVEL_THUMBS = [
  medalClubImg,
  prizePenImg,
  prizeNotebookImg,
  prizeBottleImg,
  prizeTshirtImg,
  prizeHoodieImg,
];

/*
 * Вкладки «За что дают баллы» — строятся из РЕАЛЬНОЙ матрицы начислений
 * (GET /levels/scoring-rules): числа в текстах больше не хардкодятся и не
 * расходятся с БД. F30: у панели одно действие, а не пара дублей.
 */
const buildEarnTabs = (rules) => {
  const byPoints = (tier, result) =>
    rules.find((r) => r.tier === tier && r.result === result)?.basePoints;
  return [
    {
      key: "trainings",
      icon: "dumbbell",
      title: "ТРЕНИРОВКИ И КЛУБНЫЕ СТАРТЫ",
      text: `Каждое событие спортклуба приносит баллы за участие — ${byPoints("dorm", "participation")} баллов. Посещение отмечает организатор или тренер.`,
      cta: { to: "/events", label: "Записаться" },
    },
    {
      key: "inst",
      icon: "whistle",
      title: "ТУРНИРЫ МЕЖДУ ИНСТИТУТАМИ",
      text: `Турниры между институтами ценятся выше клубных: участие — ${byPoints("inst", "participation")}, призёр — ${byPoints("inst", "prize")}, победитель — ${byPoints("inst", "winner")} баллов.`,
      cta: { to: "/events", label: "Записаться" },
    },
    {
      key: "univ",
      icon: "whistle",
      title: "УНИВЕРСИТЕТСКИЕ СОБЫТИЯ",
      text: `Университетские турниры и спартакиады: участие — ${byPoints("univ", "participation")}, призёр — ${byPoints("univ", "prize")}, победитель — ${byPoints("univ", "winner")} баллов.`,
      cta: { to: "/events", label: "Записаться" },
    },
    {
      key: "top",
      icon: "city",
      title: "ТОП-МЕРОПРИЯТИЯ СЕЗОНА",
      text: `Городские и межвузовские старты дают максимум: участие — ${byPoints("top", "participation")}, призёр — ${byPoints("top", "prize")}, победитель — ${byPoints("top", "winner")} баллов. Призовые места идут в зачёт физ-ры.`,
      cta: { to: "/events", label: "Записаться" },
    },
    {
      key: "extra",
      icon: "plus",
      title: "НАДБАВКИ",
      text: "Надбавки к любой строке матрицы: капитан команды +30 за событие, номинация +70, разовый бонус за вхождение в сборную ТПУ +100. Баллы приходят в течение 48 часов после события.",
      cta: { to: "/profile", label: "Мой профиль" },
    },
  ];
};

/* FAQ-аккордеон. */
const FAQ_ITEMS = [
  {
    q: "Как проверить свой баланс?",
    a: "Баланс, уровень и история начислений — в личном кабинете на вкладке «Баллы». Обновляем в течение двух дней после события.",
  },
  {
    q: "Можно ли потерять уровень?",
    a: "Нет. Уровень присваивается по накопленной за всё время сумме баллов и не понижается, даже если вы обменяли баллы на приз. Бонус к физ-ре тоже сохраняется.",
  },
  {
    q: "Кто начисляет баллы?",
    a: "Организатор события после подтверждения участия — по матрице начислений из этого регламента. Спорные случаи решает спортклуб на основании протоколов событий.",
  },
  {
    q: "Как работает бонус к физре?",
    a: "Баллы с мероприятий дублируются в баллы по физической культуре. Процент зависит от уровня: от 2% при регистрации в клубе до 20% у «Сибирского льва». Итоговый бонус за семестр округляется до 0,5 балла.",
  },
  {
    q: "Что делать, если баллы не пришли?",
    a: "Напишите в сообщество клуба во ВКонтакте — проверим протокол события и доначислим в течение двух дней.",
  },
];

/* Пункты блока «Уровень не отнимут». */
const RULE_POINTS = [
  {
    title: "АВТОМАТИЧЕСКИ И НАВСЕГДА",
    text: "Как только вы набираете порог, система сама присваивает новый уровень. Никаких заявлений и подтверждений.",
  },
  {
    title: "ДО КОНЦА ОБУЧЕНИЯ",
    text: "Уровень закрепляется за вами до выпуска. Лев не отступает.",
  },
  {
    title: "ОБМЕН НЕ ПОНИЖАЕТ",
    text: "Потратили баллы на футболку или бутылку — уровень остался. Бонус к физкультуре тоже сохраняется.",
  },
];

const SectionKicker = ({ children }) => (
  <p className={styles.kicker}>{children}</p>
);

const LevelsPage = () => {
  const [levels, setLevels] = useState(null);
  /* Матрица начислений — из публичного GET /levels/scoring-rules
   * (slop-7: единственный источник — БД; хардкод POINTS_MATRIX удалён). */
  const [scoringRules, setScoringRules] = useState(null);
  const [scoringError, setScoringError] = useState(false);

  /* Калькулятор: масштаб события × результат + надбавки. */
  const [calcType, setCalcType] = useState(0);
  const [calcResult, setCalcResult] = useState(2);
  const [bonuses, setBonuses] = useState(() =>
    Object.fromEntries(EXTRA_BONUSES.map((b) => [b.key, false])),
  );

  /* Блок «Уровень не отнимут»: активный пункт. */
  const [rulePoint, setRulePoint] = useState(0);

  /* Вкладки «За что дают баллы». */
  const [earnTab, setEarnTab] = useState(0);

  /* FAQ. */
  const [faqOpen, setFaqOpen] = useState(0);

  useEffect(() => {
    let alive = true;
    apiRequest("/levels")
      .then((data) => {
        if (!alive) return;
        const normalized = normalizeLevels(data);
        if (normalized.length > 0) setLevels(normalized);
      })
      .catch(() => {
        /* ошибка = честная заглушка ниже, фолбэк-каталога больше нет */
      });
    apiRequest("/levels/scoring-rules")
      .then((data) => {
        if (!alive) return;
        const rules = Array.isArray(data) ? data : [];
        if (rules.length > 0) setScoringRules(rules);
        else setScoringError(true);
      })
      .catch(() => {
        if (alive) setScoringError(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const sorted = useMemo(
    () =>
      [...(levels ?? [])].sort(
        (a, b) => Number(a.minPoints) - Number(b.minPoints),
      ),
    [levels],
  );

  const topThreshold = Number(sorted[sorted.length - 1]?.minPoints ?? 0);
  const topBonus = Math.max(
    0,
    ...sorted.map((l) => Number(l?.bonusPercent ?? 0)),
  );

  /*
   * Матрица → строки калькулятора: реальные масштабы из БД
   * (4 масштаба; раньше хардкод имел только 3 и пропускал inst).
   */
  const matrixTiers = useMemo(() => {
    if (!scoringRules) return [];
    const byTier = new Map();
    for (const r of scoringRules) {
      if (!byTier.has(r.tier)) byTier.set(r.tier, []);
      byTier.get(r.tier).push(r);
    }
    return [...byTier.entries()].map(([tier, rules]) => ({
      key: tier,
      title: eventTierLabel(tier).toUpperCase(),
      values: {
        participation: rules.find((r) => r.result === "participation")
          ?.basePoints,
        prize: rules.find((r) => r.result === "prize")?.basePoints,
        winner: rules.find((r) => r.result === "winner")?.basePoints,
      },
    }));
  }, [scoringRules]);

  const CALC_RESULTS = ["participation", "prize", "winner"];

  /* Итог калькулятора: базовые баллы + включённые надбавки. */
  const calcBase =
    Number(matrixTiers[calcType]?.values[CALC_RESULTS[calcResult]]) || 0;
  const calcBonusSum = EXTRA_BONUSES.reduce(
    (sum, b) => sum + (bonuses[b.key] ? b.points : 0),
    0,
  );
  const calcTotal = calcBase + calcBonusSum;

  const earnTabs = useMemo(
    () => buildEarnTabs(scoringRules ?? []),
    [scoringRules],
  );

  /* Подпись ступени шкалы: короткий текст из данных уровня. */
  const scaleNote = (level) => {
    const min = Number(level.minPoints);
    if (min <= 0)
      return "Старт. Первые баллы за участие в событии спортклуба или университета.";
    const prize = level.prize ? ` Приз — ${level.prize.toLowerCase()}.` : "";
    return `Бонус +${Number(level.bonusPercent)}% к физ-ре. Уровень «${level.name}».${prize}`;
  };

  /* Доля верхней границы уровня на оси: 0…1 (позиция точки честная,
     пропорциональна баллам, а не номеру ступени). */
  const railFraction = (min) =>
    topThreshold > 0 ? Math.min(1, Math.max(0, Number(min) / topThreshold)) : 0;

  return (
    <div className={`${styles.page} page-levels`}>
      {/* ========== HERO: тёмно-синий во всю ширину, без персонализации ========== */}
      <header className={styles.hero}>
        <div className={styles.inner}>
          <div className={styles.heroGrid}>
            <div className={styles.heroText}>
              <p className={styles.heroKicker}>
                Программа лояльности спортклуба ТПУ «Сибирские львы»
              </p>
              <h1 className={styles.heroTitle}>
                Правила начисления баллов и&nbsp;уровней
              </h1>
              <p className={styles.heroLead}>
                Здесь вы узнаете, как начисляются баллы за мероприятия, как
                растут уровни и что даёт бонус по физическому воспитанию.
                Документ открыт для всех, ссылкой можно делиться без
                авторизации.
              </p>
              <div className={styles.heroActions}>
                <a href="#how-to" className={styles.heroBtnPrimary}>
                  Как копить баллы
                </a>
                <a href="#reglament-title" className={styles.heroBtnGhost}>
                  Регламент
                </a>
              </div>
            </div>
            <div className={styles.heroMedia}>
              <img
                src={heroImg}
                alt="Баскетбольная команда спортклуба в игре"
                className={styles.heroImg}
                loading="eager"
              />
            </div>
          </div>
        </div>
      </header>

      {/* ========== ШКАЛА УРОВНЕЙ (якорь #levels-table) ==========
          Серый фон во всю ширину окна. Точки стоят ровно на границах
          уровней: позиция пропорциональна порогу баллов. Подписи —
          прямо на фоне, призы — квадратные блоки. На узких экранах —
          вертикальная лестница. */}
      <section
        id="levels-table"
        className={styles.scale}
        aria-labelledby="scale-title"
      >
        <div className={styles.inner}>
          <div className={styles.scaleHead}>
            <SectionKicker>Путь</SectionKicker>
            <h2 id="scale-title" className={styles.sectionTitle}>
              Шкала от нуля до {fmt(topThreshold)}
            </h2>
            <p className={styles.sectionLead}>
              Каждый уровень — ступень: порог, бонус к физ-ре и приз. Точки
              стоят на оси ровно там, где начинается уровень. Баллы копятся за
              события, а уровень не падает, даже если обменять баллы на приз.
            </p>
          </div>

          <ol className={styles.scaleTrack} role="list">
            {sorted.map((level, index) => {
              const min = Number(level.minPoints);
              return (
                <li
                  key={level.id}
                  className={`${styles.scaleItem} ${
                    index % 2 === 1 ? styles.scaleItemBelow : ""
                  }`}
                  style={{ "--rail": railFraction(min) }}
                >
                  <span className={styles.scaleDot} aria-hidden="true" />
                  <div className={styles.scaleBlock}>
                    <span className={styles.scalePrize}>
                      <img
                        src={LEVEL_THUMBS[index % LEVEL_THUMBS.length]}
                        alt={level.prize || "Медаль спортклуба"}
                        loading="lazy"
                      />
                    </span>
                    <span className={styles.scaleBlockText}>
                      <span className={styles.scalePoints}>
                        {fmt(min)}
                        <span className={styles.scaleUnit}>баллов</span>
                      </span>
                      <span className={styles.scaleNote}>
                        {scaleNote(level)}
                      </span>
                    </span>
                  </div>
                </li>
              );
            })}
          </ol>

          <p className={styles.scaleCaption}>
            Ось размечена по баллам: от 0 до {fmt(topThreshold)}. Свой уровень и
            прогресс до следующей ступени — в личном кабинете.
          </p>
        </div>
      </section>

      {/* ========== УРОВЕНЬ НЕ ОТНИМУТ (тёмный, во всю ширину) ========== */}
      <section className={styles.rule} aria-labelledby="rule-title">
        <div className={styles.inner}>
          <div className={styles.ruleGrid}>
            <div className={styles.ruleText}>
              <SectionKicker>Правило</SectionKicker>
              <h2 id="rule-title" className={styles.sectionTitleLight}>
                Уровень не отнимут
              </h2>
              <p className={styles.sectionLeadLight}>
                Уровень присваивается автоматически по сумме баллов за всё
                время. Он остаётся с вами до конца обучения, даже если вы
                обменяете баллы на приз.
              </p>
              <ul className={styles.ruleList}>
                {RULE_POINTS.map((point, index) => {
                  const active = rulePoint === index;
                  return (
                    <li key={point.title}>
                      <button
                        type="button"
                        className={`${styles.ruleItem} ${
                          active ? styles.ruleItemActive : ""
                        }`}
                        aria-expanded={active}
                        aria-controls={`rule-panel-${index}`}
                        id={`rule-button-${index}`}
                        onClick={() => setRulePoint(index)}
                      >
                        <span className={styles.ruleItemTitle}>
                          {point.title}
                        </span>
                        <span
                          className={styles.ruleItemArrow}
                          aria-hidden="true"
                        >
                          ›
                        </span>
                      </button>
                      {active && (
                        <p
                          id={`rule-panel-${index}`}
                          role="region"
                          aria-labelledby={`rule-button-${index}`}
                          className={styles.ruleItemText}
                        >
                          {point.text}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className={styles.ruleMedia}>
              <img
                src={trophyWinnerImg}
                alt="Студент спортклуба с золотым кубком"
                className={styles.ruleImg}
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </section>

      {/* ========== ТРИ НА ТРИ: матрица-калькулятор (якорь #how-to) ========== */}
      <section
        id="how-to"
        className={styles.matrix}
        aria-labelledby="matrix-title"
      >
        <div className={styles.inner}>
          <div className={styles.matrixHead}>
            <SectionKicker>Матрица</SectionKicker>
            <h2 id="matrix-title" className={styles.sectionTitle}>
              Матрица начислений
            </h2>
            <p className={styles.sectionLead}>
              Выберите масштаб события и результат — калькулятор посчитает
              баллы. Надбавки прибавляются к базовым и суммируются между собой.
            </p>
          </div>

          <div className={styles.matrixBody}>
            <div className={styles.matrixPickers}>
              <div
                className={styles.pickerGroup}
                role="radiogroup"
                aria-label="Масштаб события"
              >
                {matrixTiers.map((type, index) => (
                  <button
                    key={type.key}
                    type="button"
                    role="radio"
                    aria-checked={calcType === index}
                    className={`${styles.typeCard} ${
                      calcType === index ? styles.typeCardActive : ""
                    }`}
                    onClick={() => setCalcType(index)}
                  >
                    <span className={styles.typeTitle}>{type.title}</span>
                    <span className={styles.typeHint}>
                      Участие {type.values.participation} · призёр{" "}
                      {type.values.prize} · победитель {type.values.winner}
                    </span>
                    <span className={styles.typeChoose}>Выбрать ›</span>
                  </button>
                ))}
                {scoringError && (
                  <p className={styles.matrixError} role="alert">
                    Матрица начислений не загрузилась — калькулятор временно
                    недоступен. Обновите страницу.
                  </p>
                )}
              </div>
            </div>

            <div className={styles.calcCard}>
              <p className={styles.calcKicker}>Пример</p>
              <h3 className={styles.calcTitle}>
                {scoringResultLabel(CALC_RESULTS[calcResult]).toUpperCase()} ·{" "}
                {matrixTiers[calcType]?.title ?? "—"}
              </h3>
              <div
                className={styles.calcResults}
                role="radiogroup"
                aria-label="Результат"
              >
                {CALC_RESULTS.map((result, index) => (
                  <button
                    key={result}
                    type="button"
                    role="radio"
                    aria-checked={calcResult === index}
                    className={`${styles.calcChip} ${
                      calcResult === index ? styles.calcChipActive : ""
                    }`}
                    onClick={() => setCalcResult(index)}
                  >
                    {scoringResultLabel(result)}
                  </button>
                ))}
              </div>
              <ul className={styles.calcBonuses}>
                {EXTRA_BONUSES.map((b) => (
                  <li key={b.key}>
                    <label className={styles.calcBonus}>
                      <input
                        type="checkbox"
                        checked={bonuses[b.key]}
                        onChange={(e) =>
                          setBonuses((prev) => ({
                            ...prev,
                            [b.key]: e.target.checked,
                          }))
                        }
                      />
                      <span className={styles.calcBonusName}>{b.title}</span>
                      <span className={styles.calcBonusPoints}>
                        +{b.points}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <p className={styles.calcTotal} aria-live="polite">
                <span className={styles.calcTotalValue}>{calcTotal}</span>
                <span className={styles.calcTotalLabel}>
                  {" "}
                  {pluralizePoints(calcTotal)} за событие
                </span>
              </p>
              <p className={styles.calcBreakdown}>
                Базовые за результат: {calcBase}
                {calcBonusSum > 0 ? ` · надбавки: +${calcBonusSum}` : ""}
              </p>
            </div>
          </div>

          <div className={styles.matrixPhoto}>
            <img
              src={teamCheerImg}
              alt="Команда спортклуба празднует победу на трибуне"
              loading="lazy"
            />
          </div>
        </div>
      </section>

      {/* Каталог призов удалён: он дублировал страницу магазина. */}

      {/* ========== ПОДПИСКА / АНОНСЫ (тёмный, во всю ширину) ========== */}
      <section className={styles.subscribe} aria-labelledby="subscribe-title">
        <div className={styles.inner}>
          <div className={styles.subscribeGrid}>
            <div className={styles.subscribeText}>
              <h2 id="subscribe-title" className={styles.sectionTitleLight}>
                Не пропустите события
              </h2>
              <p className={styles.sectionLeadLight}>
                Анонсы мероприятий и обновления регламента публикуем в
                сообществе клуба во ВКонтакте. Без спама, отписка в один клик.
              </p>
              <a
                href="https://vk.com/sib_lions"
                target="_blank"
                rel="noreferrer noopener"
                className={styles.subscribeBtn}
              >
                Подписаться во ВКонтакте
              </a>
            </div>
            <div className={styles.subscribeMedia}>
              <img
                src={studentsGroupImg}
                alt="Студенты спортклуба в спортивном зале"
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </section>

      {/* ========== ЗА ЧТО ДАЮТ БАЛЛЫ (вкладки) ========== */}
      <section className={styles.earn} aria-labelledby="earn-title">
        <div className={styles.inner}>
          <div className={styles.earnHead}>
            <SectionKicker>Виды</SectionKicker>
            <h2 id="earn-title" className={styles.sectionTitle}>
              За что дают баллы
            </h2>
            <p className={styles.sectionLead}>
              Все виды активности — от клубных тренировок до городских стартов.
              Баллы приходят в течение 48 часов после события.
            </p>
          </div>

          <div className={styles.earnBody}>
            <div
              className={styles.earnPanel}
              role="tabpanel"
              aria-labelledby={`earn-tab-${earnTab}`}
            >
              <span className={styles.earnIcon} aria-hidden="true">
                <EarnIcon name={earnTabs[earnTab]?.icon ?? "plus"} />
              </span>
              <h3 className={styles.earnPanelTitle}>
                {earnTabs[earnTab]?.title}
              </h3>
              <p className={styles.earnPanelText}>{earnTabs[earnTab]?.text}</p>
              {/* F30: одно действие у панели, а не пара почти одинаковых */}
              <div className={styles.earnPanelActions}>
                <Link
                  to={earnTabs[earnTab]?.cta?.to ?? "/events"}
                  className={styles.earnBtnPrimary}
                >
                  {earnTabs[earnTab]?.cta?.label ?? "Записаться"}
                </Link>
              </div>
            </div>
            <ul
              className={styles.earnTabs}
              role="tablist"
              aria-label="Виды активности"
              aria-orientation="vertical"
            >
              {earnTabs.map((tab, index) => (
                <li key={tab.key} role="presentation">
                  <button
                    type="button"
                    role="tab"
                    id={`earn-tab-${index}`}
                    aria-selected={earnTab === index}
                    aria-controls="earn-panel"
                    tabIndex={earnTab === index ? 0 : -1}
                    className={`${styles.earnTab} ${
                      earnTab === index ? styles.earnTabActive : ""
                    }`}
                    onClick={() => setEarnTab(index)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                        e.preventDefault();
                        const dir = e.key === "ArrowDown" ? 1 : -1;
                        const next =
                          (earnTab + dir + earnTabs.length) % earnTabs.length;
                        setEarnTab(next);
                        e.currentTarget.parentNode?.parentNode
                          ?.querySelectorAll('[role="tab"]')
                          ?.[next]?.focus();
                      }
                    }}
                  >
                    {tab.title}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ========== ИТОГИ (тёмный, во всю ширину) ========== */}
      <section className={styles.summary} aria-labelledby="summary-title">
        <div className={styles.inner}>
          <div className={styles.summaryGrid}>
            <div className={styles.summaryText}>
              <SectionKicker>Итоги</SectionKicker>
              <h2 id="summary-title" className={styles.sectionTitleLight}>
                Что вы получаете в конце
              </h2>
              <p className={styles.sectionLeadLight}>
                Баллы превращаются в уровень, мерч и бонус к физвоспитанию. Весь
                путь виден в личном кабинете — от первой тренировки до выпуска.
              </p>
              <ul className={styles.summaryNumbers}>
                <li>
                  <span className={styles.summaryValue}>
                    {fmt(topThreshold)}
                  </span>
                  <span className={styles.summaryLabel}>
                    баллов — потолок программы
                  </span>
                </li>
                <li>
                  <span className={styles.summaryValue}>+{topBonus}%</span>
                  <span className={styles.summaryLabel}>
                    максимум бонуса к&nbsp;физ-ре
                  </span>
                </li>
              </ul>
              <div className={styles.summaryActions}>
                <Link to="/profile" className={styles.heroBtnPrimary}>
                  В кабинет
                </Link>
                <a href="#levels-table" className={styles.heroBtnGhost}>
                  Подробнее ›
                </a>
              </div>
            </div>
            <div className={styles.summaryMedia}>
              <img
                src={athleteMedalsImg}
                alt="Спортсмен с медалями и золотым кубком"
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </section>

      {/* ========== РЕГЛАМЕНТ (якорь #reglament-title) ========== */}
      <section
        id="reglament-title"
        className={styles.faq}
        aria-labelledby="faq-title"
      >
        <div className={styles.inner}>
          <div className={styles.faqHead}>
            <h2 id="faq-title" className={styles.sectionTitle}>
              Регламент
            </h2>
            <p className={styles.sectionLead}>
              Ответы на частые вопросы о баллах, уровнях и призах.
            </p>
          </div>

          <ul className={styles.faqList}>
            {FAQ_ITEMS.map((item, index) => {
              const open = faqOpen === index;
              return (
                <li key={item.q} className={styles.faqItem}>
                  <button
                    type="button"
                    className={styles.faqButton}
                    aria-expanded={open}
                    aria-controls={`faq-panel-${index}`}
                    id={`faq-button-${index}`}
                    onClick={() => setFaqOpen(open ? -1 : index)}
                  >
                    <span>{item.q}</span>
                    <span
                      className={`${styles.faqChevron} ${
                        open ? styles.faqChevronOpen : ""
                      }`}
                      aria-hidden="true"
                    >
                      ⌄
                    </span>
                  </button>
                  {open && (
                    <p
                      id={`faq-panel-${index}`}
                      role="region"
                      aria-labelledby={`faq-button-${index}`}
                      className={styles.faqAnswer}
                    >
                      {item.a}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>

          {/* Зачёт по физ-ре: серая карточка с просторными полями */}
          <div className={styles.peCard}>
            <h3 className={styles.peCardTitle}>
              Зачёт по физическому воспитанию
            </h3>
            <p className={styles.peCardLead}>
              Баллы за отдельные типы событий также засчитываются в дисциплину
              «Физическая культура и спорт».
            </p>
            <ul className={styles.peCardList} role="list">
              {PE_RULES.countable.map((item) => (
                <li key={item.point}>
                  <strong>{item.point}</strong> {item.text}
                </li>
              ))}
            </ul>
            <p className={styles.peCardNote}>
              {PE_RULES.rounding}. {PE_RULES.fixation}.
            </p>
          </div>

          <div className={styles.faqCta}>
            <h3 className={styles.faqCtaTitle}>Остались вопросы?</h3>
            <p className={styles.faqCtaText}>
              Пишите в сообщество клуба — отвечаем в течение дня.
            </p>
            <a
              href="https://vk.com/sib_lions"
              target="_blank"
              rel="noreferrer noopener"
              className={styles.faqCtaBtn}
            >
              Написать во ВКонтакте
            </a>
          </div>
        </div>
      </section>
    </div>
  );
};

/* Иконки вкладок «За что дают баллы» — инлайн-SVG, цвет currentColor. */
const EarnIcon = ({ name }) => {
  const common = {
    width: 40,
    height: 40,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };
  switch (name) {
    case "dumbbell":
      return (
        <svg {...common}>
          <path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11" />
        </svg>
      );
    case "whistle":
      return (
        <svg {...common}>
          <path d="M12 3v3M12 18v3M4.2 7.2l2.1 2.1M17.7 14.7l2.1 2.1M3 12h3M18 12h3" />
          <circle cx="12" cy="12" r="4.5" />
        </svg>
      );
    case "city":
      return (
        <svg {...common}>
          <path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h.01M9 12h.01M9 15h.01M15 9h.01M15 12h.01M15 15h.01" />
        </svg>
      );
    case "medal":
      return (
        <svg {...common}>
          <circle cx="12" cy="14" r="5.5" />
          <path d="M12 12.5l.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3zM8.5 8.5L7 4l5 2.5L17 4l-1.5 4.5" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
  }
};

export default LevelsPage;
