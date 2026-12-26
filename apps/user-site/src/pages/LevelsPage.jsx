import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./LevelsPage.module.css";
import "./tokens.css";
import "./base.css";
import { apiRequest } from "../auth/apiClient";
import {
  EXTRA_BONUSES,
  PE_RULES,
  normalizeLevels,
  normalizeScoringRules,
} from "./levelsData";
import { pluralizePoints, getLevelTier } from "../Profile/tabs/pointsUtils.js";

/*
  Публичная страница «Правила и уровни» (/levels).

  ФИКС ПАДЕНИЯ: страница импортировала LEVELS_FALLBACK и POINTS_MATRIX,
  которых больше нет в levelsData.js (удалены slop-аудитом как фронтовые
  копии данных БД). Отсюда SyntaxError при lazy-загрузке роута.

  Теперь оба набора datang из API и только из API:
    • GET /levels               → шкала уровней (порог, бонус, приз, цвет);
    • GET /levels/scoring-rules → матрица начислений (tier × result,
                                  basePoints, appliesToPhysEd).
  Никаких фолбэк-значений: загрузка = скелетон, ошибка = сообщение + повтор,
  пустой ответ = честная заглушка. Тексты регламента (надбавки, физ-ра,
  FAQ) остаются в levelsData.js — у них нет справочника в БД.

  Контент-реструктуризация 24.12 (аудит страницы):
    • секция «За что дают баллы» удалена: вкладки пересказывали ту же
      матрицу, а подписи вкладок («Тренировки») не совпадали с подписями
      строк матрицы («Общежитие»); ролевые надбавки переехали в полосу
      «Надбавки» под матрицей, SLA «48 часов» назван один раз;
    • FAQ сжат 5 → 4: «потерять уровень» дублировал аккордеон «Уровень
      не отнимут», «как работает бонус к физре» стал указателем на блок
      зачёта; VK-CTA в одном месте (подписка), а не в двух;
    • блок зачёта по физ-ре не ссылается на внешнее положение («п. 1–7»):
      состав зачитываемого собирается из живой матрицы (appliesToPhysEd)
      и ролевых надбавок; ложное «округление до 0,5 балла» снято
      (PhysEdBonusHandler округляет до целого);
    • «0 барьеров для входа» → честная цифра: количество масштабов
      событий из матрицы;
    • дизайн: primary вернулась к канону §6.3 (navy + §2.4-отделение от
      navy-полосы, как на главной), фокус на navy — белила (§7.1),
      «физ-ра»-метка на --color-success-ink (2.39 → 6.00), hero на
      --gradient-hero, статусы/скелетоны — классы модуля с токенами
      (в dark больше не светятся белыми ящиками).
*/

import heroImg from "../image/rules/hero-basketball.png";
import trophyWinnerImg from "../image/rules/trophy-winner.png";
import studentsGroupImg from "../image/rules/students-group.png";
import athleteMedalsImg from "../image/rules/athlete-medals.png";
import prizePenImg from "../image/rules/prize-pen.png";
import prizeNotebookImg from "../image/rules/prize-notebook.png";
import prizeBottleImg from "../image/rules/prize-bottle.png";
import prizeTshirtImg from "../image/rules/prize-tshirt.png";
import prizeHoodieImg from "../image/rules/prize-hoodie.png";
import medalClubImg from "../image/trophies/medal-club.png";

const fmt = (n) => Number(n || 0).toLocaleString("ru-RU");

/* Склонение «масштаб событий» для четвёртой цифры блока чисел. */
const pluralizeTiers = (n) => {
  const abs = Math.abs(n);
  const m10 = abs % 10;
  const m100 = abs % 100;
  if (m100 >= 11 && m100 <= 14) return "масштабов событий";
  if (m10 === 1) return "масштаб событий";
  if (m10 >= 2 && m10 <= 4) return "масштаба событий";
  return "масштабов событий";
};

/* Квадратные миниатюры призов для таблицы уровней — по порядку порогов. */
const LEVEL_THUMBS = [
  medalClubImg,
  prizePenImg,
  prizeNotebookImg,
  prizeBottleImg,
  prizeTshirtImg,
  prizeHoodieImg,
];

const FAQ_ITEMS = [
  {
    q: "Как проверить свой баланс?",
    a: "Баланс, уровень и история начислений хранятся в личном кабинете на вкладке «Баллы». Обновляем в течение 48 часов после события.",
  },
  {
    q: "Кто начисляет баллы?",
    a: "Организатор события после подтверждения участия, по матрице начислений из этого регламента. Спорные случаи решает спортклуб на основании протоколов событий.",
  },
  {
    q: "Какие события дают бонус к физре?",
    a: "Смотрите отметки «физ-ра» в матрице начислений и список в блоке «Зачёт по физическому воспитанию» ниже.",
  },
  {
    q: "Что делать, если баллы не пришли?",
    a: "Напишите в сообщество клуба во ВКонтакте: проверим протокол события и доначислим.",
  },
];

const RULE_POINTS = [
  {
    title: "Автоматически и навсегда",
    text: "Как только вы набираете порог, система сама присваивает новый уровень. Никаких заявлений и подтверждений.",
  },
  {
    title: "До конца обучения",
    text: "Уровень закрепляется за вами до выпуска. Лев не отступает.",
  },
  {
    title: "Обмен не понижает",
    text: "Потратили баллы на футболку или бутылку: уровень остался. Бонус к физкультуре тоже сохраняется.",
  },
];

/* Состояния загрузки/ошибки и скелетоны — классы модуля (.stateBox,
   .skelLine): прежние инлайн-стили с захардкоженными светлыми hex
   светились белыми ящиками в тёмной теме (§2.8.6 DESIGN). */

const LevelsPage = () => {
  const [levels, setLevels] = useState([]);
  const [matrix, setMatrix] = useState({ rows: [], columns: [], total: 0 });
  const [status, setStatus] = useState("loading"); // loading | ready | error
  const [matrixStatus, setMatrixStatus] = useState("loading");
  const [errorText, setErrorText] = useState("");
  const [nonce, setNonce] = useState(0);

  const [calcRow, setCalcRow] = useState(0);
  const [calcCol, setCalcCol] = useState(0);
  const [bonuses, setBonuses] = useState(() =>
    Object.fromEntries(EXTRA_BONUSES.map((b) => [b.key, false])),
  );
  const [rulePoint, setRulePoint] = useState(0);
  const [faqOpen, setFaqOpen] = useState(0);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    setStatus("loading");
    setMatrixStatus("loading");
    setErrorText("");

    const loadLevels = apiRequest("/levels", { method: "GET" })
      .then((data) => {
        if (!alive) return;
        setLevels(normalizeLevels(data));
        setStatus("ready");
      })
      .catch((err) => {
        if (!alive) return;
        setLevels([]);
        setStatus("error");
        setErrorText(err?.message || "Не удалось загрузить шкалу уровней");
      });

    const loadMatrix = apiRequest("/levels/scoring-rules", { method: "GET" })
      .then((data) => {
        if (!alive) return;
        setMatrix(normalizeScoringRules(data));
        setMatrixStatus("ready");
      })
      .catch(() => {
        if (!alive) return;
        setMatrix({ rows: [], columns: [], total: 0 });
        setMatrixStatus("error");
      });

    Promise.allSettled([loadLevels, loadMatrix]);
    return () => {
      alive = false;
    };
  }, [nonce]);

  const sorted = levels; // normalizeLevels уже сортирует по порогу
  const topThreshold = Number(sorted[sorted.length - 1]?.minPoints ?? 0);
  const topBonus = sorted.reduce(
    (max, l) => Math.max(max, Number(l?.bonusPercent ?? 0)),
    0,
  );

  const rows = matrix.rows;
  const cols = matrix.columns;
  const hasMatrix = rows.length > 0 && cols.length > 0;

  /* Индексы выбора не должны вылезать за границы после перезагрузки данных. */
  const safeRow = Math.min(calcRow, Math.max(0, rows.length - 1));
  const safeCol = Math.min(calcCol, Math.max(0, cols.length - 1));
  const activeCell = hasMatrix ? (rows[safeRow]?.cells[safeCol] ?? null) : null;

  const calcBase = activeCell ? Number(activeCell.points) : 0;
  const calcBonusSum = EXTRA_BONUSES.reduce(
    (sum, b) => sum + (bonuses[b.key] ? b.points : 0),
    0,
  );
  const calcTotal = calcBase + calcBonusSum;

  const railFraction = (min) =>
    topThreshold > 0 ? Math.min(1, Math.max(0, Number(min) / topThreshold)) : 0;

  const gridCols = {
    display: "grid",
    gridTemplateColumns: `minmax(150px, 1.5fr) repeat(${Math.max(
      1,
      cols.length,
    )}, minmax(74px, 1fr))`,
    gap: 8,
    alignItems: "stretch",
  };

  /* Зачёт по физ-ре: «что засчитывается» собирается из живой матрицы
     (appliesToPhysEd), а не хранится вторым текстом — правила меняет
     админ в справочнике, страница следует за ним. */
  const peTiers = useMemo(() => {
    if (!hasMatrix) return [];
    return rows
      .map((row) => {
        const counted = cols
          .map((col, index) => ({ col, cell: row.cells[index] }))
          .filter(({ cell }) => cell?.appliesToPhysEd)
          .map(({ col }) => col.label.toLowerCase());
        return { key: row.key, label: row.label, counted };
      })
      .filter((row) => row.counted.length > 0);
  }, [rows, cols, hasMatrix]);

  const peSkippedTiers = useMemo(
    () =>
      hasMatrix
        ? rows
            .filter((row) => !row.cells.some((cell) => cell?.appliesToPhysEd))
            .map((row) => row.label.toLowerCase())
        : [],
    [rows, hasMatrix],
  );

  /* «участие, призёр и победитель» — естественное перечисление. */
  const listRu = (items) =>
    items.length <= 1
      ? items.join("")
      : `${items.slice(0, -1).join(", ")} и ${items[items.length - 1]}`;

  return (
    <div className={`${styles.page} page-levels`}>
      <style>{`@keyframes levelsSkel{from{background-position:200% 0}to{background-position:-200% 0}}`}</style>

      <a className={styles.skipLink} href="#levels-table">
        К шкале уровней
      </a>

      {/* ========== HERO ========== */}
      <header className={styles.hero}>
        <div className={`container ${styles.heroInner}`}>
          <div className={styles.heroText}>
            <p className={styles.heroByline}>
              Программа лояльности спортклуба ТПУ «Сибирские львы»
            </p>
            <h1 className={styles.heroTitle}>
              Правила начисления баллов и&nbsp;уровней
            </h1>
            <p className={`${styles.heroLead} lead`}>
              Как начисляются баллы за события, растут уровни и считается бонус
              к физическому воспитанию.
            </p>
            <div className={styles.heroActions}>
              <a href="#how-to" className={styles.btnPrimary}>
                Как копить баллы
              </a>
              <a href="#reglament-title" className={styles.btnGhost}>
                Регламент
              </a>
            </div>
          </div>
          <figure className={styles.heroPhoto}>
            <img
              src={heroImg}
              alt="Баскетбольная команда спортклуба в игре"
              className={styles.heroImg}
              loading="eager"
              fetchPriority="high"
            />
          </figure>
        </div>
      </header>

      {/* ========== ПРОГРАММА В ЧЕТЫРЁХ ЧИСЛАХ ========== */}
      <section className={styles.numbers} aria-labelledby="numbers-title">
        <div className="container">
          <div className={styles.numbersGrid}>
            <div className={styles.head}>
              <h2 id="numbers-title">Программа в четырёх числах</h2>
              <p className="lead">
                Ступени программы, верхний порог, максимум бонуса и масштабы
                событий.
              </p>
            </div>
            <ul className={styles.figures} role="list">
              <li className={styles.figureItem}>
                <b className="num">
                  {status === "ready" ? sorted.length : "—"}
                </b>
                <span>ступеней в программе</span>
              </li>
              <li className={styles.figureItem}>
                <b className="num">
                  {status === "ready" ? fmt(topThreshold) : "—"}
                </b>
                <span>баллов, верхний порог</span>
              </li>
              <li className={styles.figureItem}>
                <b className="num">
                  {status === "ready" ? `+${topBonus}%` : "—"}
                </b>
                <span>максимум бонуса к физ-ре</span>
              </li>
              <li className={styles.figureItem}>
                <b className="num">
                  {matrixStatus === "ready" ? rows.length : "—"}
                </b>
                <span>{pluralizeTiers(rows.length)}</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* ========== ШКАЛА УРОВНЕЙ ========== */}
      <section
        id="levels-table"
        className={styles.ladder}
        aria-labelledby="scale-title"
        aria-busy={status === "loading"}
      >
        <div className="container">
          <div className={styles.head}>
            <h2 id="scale-title">
              {status === "ready" && topThreshold > 0
                ? `Шкала от нуля до ${fmt(topThreshold)}`
                : "Шкала уровней"}
            </h2>
            <p className="lead">
              Порог, бонус к физ-ре и приз за переход читаются из справочника
              уровней клуба.
            </p>
          </div>

          {status === "loading" && (
            <div className={styles.skelStack} aria-hidden="true">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <span key={i} className={styles.skelLine} />
              ))}
            </div>
          )}

          {status === "error" && (
            <div className={styles.stateBox} role="alert">
              <b className={styles.stateTitle}>Шкала уровней недоступна</b>
              {errorText}. Данные приходят из справочника клуба, подставлять
              выдуманные пороги мы не будем.
              <div>
                <button
                  type="button"
                  className={styles.retryBtn}
                  onClick={reload}
                >
                  Повторить загрузку
                </button>
              </div>
            </div>
          )}

          {status === "ready" && sorted.length === 0 && (
            <div className={styles.stateBox}>
              <b className={styles.stateTitle}>Справочник уровней пуст</b>
              Администратор ещё не задал ступени программы. Как только они
              появятся, шкала заполнится автоматически.
            </div>
          )}

          {status === "ready" && sorted.length > 0 && (
            <>
              <table className={styles.ladderTable}>
                <caption className={styles.tableCaption}>
                  Уровни программы: порог в баллах, бонус и приз за переход
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Порог</th>
                    <th scope="col">Ступень</th>
                    <th scope="col">Уровень</th>
                    <th scope="col">Бонус к физ-ре</th>
                    <th scope="col">Приз за переход</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((level, index) => {
                    const tier = getLevelTier(level, sorted);
                    const isTop = index === sorted.length - 1;
                    return (
                      <tr
                        key={level.id}
                        className={isTop ? styles.ladderTop : ""}
                      >
                        <th scope="row" className={styles.cellThreshold}>
                          <span className={`num ${styles.thresholdNum}`}>
                            {fmt(level.minPoints)}
                          </span>
                          <span className={styles.cellUnit}>баллов</span>
                        </th>
                        <td data-label="Ступень" className={styles.cellTier}>
                          {tier || "Старт"}
                        </td>
                        <td data-label="Уровень" className={styles.cellName}>
                          <span
                            aria-hidden="true"
                            style={{
                              display: "inline-block",
                              width: 10,
                              height: 10,
                              borderRadius: "50%",
                              background: level.color,
                              marginRight: 8,
                              verticalAlign: "middle",
                            }}
                          />
                          {level.name}
                        </td>
                        <td
                          data-label="Бонус к физ-ре"
                          className={styles.cellBonus}
                        >
                          <span className={styles.bonusChip}>
                            +{Number(level.bonusPercent)}%
                          </span>
                        </td>
                        <td
                          data-label="Приз за переход"
                          className={styles.cellPrize}
                        >
                          {level.prize ? (
                            <>
                              <img
                                src={LEVEL_THUMBS[index % LEVEL_THUMBS.length]}
                                alt=""
                                className={styles.prizeThumb}
                                loading="lazy"
                              />
                              <span>{level.prize}</span>
                            </>
                          ) : (
                            <span className={styles.prizeNone}>
                              Приз за эту ступень не назначен
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <figure className={styles.axis}>
                <span className={styles.axisTrack} aria-hidden="true">
                  {sorted.map((level) => (
                    <span
                      key={level.id}
                      className={styles.axisTick}
                      style={{ "--rail": railFraction(level.minPoints) }}
                    />
                  ))}
                </span>
                <figcaption className={styles.axisCaption}>
                  Позиция метки пропорциональна порогу: от 0 до{" "}
                  {fmt(topThreshold)} баллов. Свой уровень и прогресс до
                  следующей ступени видны в личном кабинете.
                </figcaption>
              </figure>
            </>
          )}
        </div>
      </section>

      {/* ========== УРОВЕНЬ НЕ ОТНИМУТ ========== */}
      <section className={styles.rule} aria-labelledby="rule-title">
        <div className={`container ${styles.ruleGrid}`}>
          <div className={styles.ruleText}>
            <h2 id="rule-title">Уровень не отнимут</h2>
            <p className={`${styles.leadLight} lead`}>
              Уровень присваивается автоматически по сумме баллов за всё время.
              Он остаётся с вами до конца обучения, даже если вы обменяете баллы
              на приз.
            </p>
            <ul className={styles.ruleList}>
              {RULE_POINTS.map((point, index) => {
                const active = rulePoint === index;
                return (
                  <li key={point.title} className={styles.ruleItem}>
                    <button
                      type="button"
                      className={`${styles.ruleButton} ${
                        active ? styles.ruleButtonActive : ""
                      }`}
                      aria-expanded={active}
                      aria-controls={`rule-panel-${index}`}
                      id={`rule-button-${index}`}
                      onClick={() => setRulePoint(index)}
                    >
                      <span className={styles.ruleTitle}>{point.title}</span>
                      <svg
                        className={`${styles.chevron} ${
                          active ? styles.chevronOpen : ""
                        }`}
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M6 9l6 6 6-6" />
                      </svg>
                    </button>
                    {active && (
                      <p
                        id={`rule-panel-${index}`}
                        role="region"
                        aria-labelledby={`rule-button-${index}`}
                        className={styles.ruleTextPanel}
                      >
                        {point.text}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
          <figure className={styles.rulePhoto}>
            <img
              src={trophyWinnerImg}
              alt="Студент спортклуба с золотым кубком"
              loading="lazy"
            />
          </figure>
        </div>
      </section>

      {/* ========== МАТРИЦА-КАЛЬКУЛЯТОР ========== */}
      <section
        id="how-to"
        className={styles.matrix}
        aria-labelledby="matrix-title"
        aria-busy={matrixStatus === "loading"}
      >
        <div className="container">
          <div className={styles.head}>
            <h2 id="matrix-title">Матрица начислений</h2>
            <p className="lead">
              Выберите масштаб события и результат: пересечение покажет базовые
              баллы. Надбавки перечислены в полосе под матрицей.
            </p>
          </div>

          {matrixStatus === "loading" && (
            <div className={styles.skelStack} aria-hidden="true">
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`${styles.skelLine} ${styles.skelLineTall}`}
                />
              ))}
            </div>
          )}

          {matrixStatus === "error" && (
            <div className={styles.stateBox} role="alert">
              <b className={styles.stateTitle}>Матрица начислений недоступна</b>
              Правила приходят из справочника клуба. Показать «примерные»
              значения нельзя: они разойдутся с реальным начислением.
              <div>
                <button
                  type="button"
                  className={styles.retryBtn}
                  onClick={reload}
                >
                  Повторить загрузку
                </button>
              </div>
            </div>
          )}

          {matrixStatus === "ready" && !hasMatrix && (
            <div className={styles.stateBox}>
              <b className={styles.stateTitle}>
                Правила начисления ещё не заданы
              </b>
              Администратор клуба заполняет матрицу «масштаб × результат». Пока
              она пуста, баллы за события не начисляются.
            </div>
          )}

          {matrixStatus === "ready" && hasMatrix && (
            <div className={styles.matrixBody}>
              <div className={styles.matrixGrid}>
                <div
                  className={styles.matrixHeadRow}
                  role="radiogroup"
                  aria-label="Результат"
                  style={gridCols}
                >
                  <span className={styles.matrixCorner} aria-hidden="true" />
                  {cols.map((col, index) => (
                    <button
                      key={col.key}
                      type="button"
                      role="radio"
                      aria-checked={safeCol === index}
                      title={col.hint}
                      className={`${styles.colHead} ${
                        safeCol === index ? styles.colHeadActive : ""
                      }`}
                      onClick={() => setCalcCol(index)}
                    >
                      {col.label}
                    </button>
                  ))}
                </div>

                {rows.map((row, index) => (
                  <div
                    className={styles.matrixRow}
                    key={row.key}
                    style={gridCols}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={safeRow === index}
                      className={`${styles.rowHead} ${
                        safeRow === index ? styles.rowHeadActive : ""
                      }`}
                      onClick={() => setCalcRow(index)}
                    >
                      <span className={styles.rowTitle}>{row.label}</span>
                      {row.hint && (
                        <span className={styles.rowHint}>{row.hint}</span>
                      )}
                    </button>
                    {row.cells.map((cell, cIndex) => {
                      const active = safeRow === index && safeCol === cIndex;
                      return (
                        <span
                          key={cols[cIndex].key}
                          className={`${styles.cell} ${
                            active ? styles.cellActive : ""
                          }`}
                          title={
                            cell
                              ? `${row.label} · ${cols[cIndex].label}: ${cell.points} баллов${
                                  cell.appliesToPhysEd
                                    ? " · идёт в зачёт физ-ры"
                                    : ""
                                }`
                              : "Правило не задано"
                          }
                        >
                          {cell ? (
                            <>
                              <span className={`num ${styles.cellNum}`}>
                                {cell.points}
                              </span>
                              {cell.appliesToPhysEd && (
                                <span
                                  aria-hidden="true"
                                  className={styles.physMark}
                                >
                                  физ-ра
                                </span>
                              )}
                            </>
                          ) : (
                            <span
                              className={`num ${styles.cellNum}`}
                              style={{ opacity: 0.4 }}
                            >
                              —
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>

              <aside className={styles.receipt} aria-label="Расчёт за событие">
                <h3 className={styles.receiptTitle}>
                  {cols[safeCol].label}, {rows[safeRow].label.toLowerCase()}
                </h3>

                {activeCell ? (
                  <p className={styles.receiptBase}>
                    Базовые за результат: <b className="num">{calcBase}</b>
                  </p>
                ) : (
                  <p className={styles.receiptBase}>
                    Для этой пары правило не задано: базовые баллы не
                    начисляются.
                  </p>
                )}

                <ul className={styles.receiptBonuses}>
                  {EXTRA_BONUSES.map((b) => (
                    <li key={b.key}>
                      <label className={styles.receiptBonus} title={b.hint}>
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
                        <span className={styles.bonusName}>{b.title}</span>
                        <span className={`num ${styles.bonusPoints}`}>
                          +{b.points}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>

                <p className={styles.receiptTotal} aria-live="polite">
                  <span className={`num ${styles.receiptTotalNum}`}>
                    {calcTotal}
                  </span>
                  <span className={styles.receiptTotalLabel}>
                    {pluralizePoints(calcTotal)} за событие
                  </span>
                </p>

                {calcBonusSum > 0 && (
                  <p className={styles.receiptBreakdown}>
                    Надбавки: +<span className="num">{calcBonusSum}</span>
                  </p>
                )}

                {activeCell?.appliesToPhysEd && (
                  <p className={styles.receiptBreakdown}>
                    Это начисление идёт в зачёт по физическому воспитанию.
                  </p>
                )}
              </aside>
            </div>
          )}

          {/* Надбавки — полоса под матрицей: константы домена из
              levelsData.js (зеркала ScoringService), условия — подписями. */}
          <div className={styles.bonusStrip}>
            <div className={styles.bonusStripLeft}>
              <h3 className={styles.bonusStripTitle}>Надбавки к событию</h3>
              <p className={styles.bonusStripNote}>
                Прибавляются к базовым баллам любой строки матрицы и суммируются
                между собой. Баллы за событие приходят в течение 48 часов после
                его окончания.
              </p>
            </div>
            <ul className={styles.bonusList} role="list">
              {EXTRA_BONUSES.map((bonus) => (
                <li key={bonus.key} className={styles.bonusRow}>
                  <span className={styles.bonusRowMain}>
                    <span className={styles.bonusRowName}>{bonus.title}</span>
                    <b className={`num ${styles.bonusRowPoints}`}>
                      +{bonus.points}
                    </b>
                  </span>
                  {bonus.hint && (
                    <span className={styles.bonusRowHint}>{bonus.hint}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ========== ПОДПИСКА ========== */}
      <section className={styles.subscribe} aria-labelledby="subscribe-title">
        <div className={`container ${styles.subscribeGrid}`}>
          <figure className={styles.subscribePhoto}>
            <img
              src={studentsGroupImg}
              alt="Студенты спортклуба в спортивном зале"
              loading="lazy"
            />
          </figure>
          <div className={styles.subscribeText}>
            <h2 id="subscribe-title">Не пропустите события</h2>
            <p className={`${styles.lead} lead`}>
              Анонсы мероприятий и изменения регламента публикуем в сообществе
              клуба во ВКонтакте.
            </p>
            <a
              href="https://vk.com/sib_lions"
              target="_blank"
              rel="noreferrer noopener"
              className={styles.btnOutline}
            >
              Подписаться во ВКонтакте
            </a>
          </div>
        </div>
      </section>

      {/* ========== РЕГЛАМЕНТ ========== */}
      <section
        id="reglament-title"
        className={styles.reglament}
        aria-labelledby="faq-title"
      >
        <div className="container">
          <div className={styles.reglamentGrid}>
            <div className={styles.reglamentLeft}>
              <h2 id="faq-title">Регламент</h2>
              <p className="lead">
                Короткие ответы о баллах, уровнях и призах. Подробные правила
                читайте в блоках выше.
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
                      <span className={styles.faqQuestion}>{item.q}</span>
                      <svg
                        className={`${styles.chevron} ${
                          open ? styles.chevronOpen : ""
                        }`}
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M6 9l6 6 6-6" />
                      </svg>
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
          </div>

          {/* Зачёт по физ-ре: без ссылок «п. 1–7» на отсутствующий документ.
              Состав зачитываемого собирается из живой матрицы
              (appliesToPhysEd) и ролевых надбавок — единый источник правды. */}
          <div className={styles.peCard}>
            <h3>Зачёт по физическому воспитанию</h3>
            <p className={styles.peLead}>
              Определённые активности зачитываются и в дисциплину «Физическая
              культура и спорт»: зачётываемые баллы увеличиваются на процент
              бонуса вашего уровня. В матрице начислений такие правила помечены
              отметкой «физ-ра».
            </p>

            <p className={styles.peSub}>Что засчитывается</p>
            <ul className={styles.peList} role="list">
              {peTiers.map((tier) => (
                <li key={tier.key} className={styles.peRow}>
                  {tier.label}:{" "}
                  {tier.counted.length === cols.length
                    ? "любые результаты"
                    : listRu(tier.counted)}
                </li>
              ))}
              {EXTRA_BONUSES.map((bonus) => (
                <li key={bonus.key} className={styles.peRow}>
                  {bonus.title}: +{bonus.points} к зачёту при любом масштабе
                </li>
              ))}
            </ul>

            <p className={styles.peSub}>Что не идёт в зачёт</p>
            <ul className={styles.peList} role="list">
              <li className={styles.peRow}>{PE_RULES.excluded}</li>
              {peSkippedTiers.length > 0 && (
                <li className={styles.peRow}>
                  Активности масштабов «{listRu(peSkippedTiers)}» дают баллы
                  программы, но в зачёт не идут.
                </li>
              )}
            </ul>

            <p className={styles.peNote}>
              {PE_RULES.fixation} Итог за семестр виден в личном кабинете.
            </p>
          </div>
        </div>
      </section>

      {/* ========== ИТОГИ ========== */}
      <section className={styles.summary} aria-labelledby="summary-title">
        <div className={`container ${styles.summaryGrid}`}>
          <div className={styles.summaryText}>
            <h2 id="summary-title">Что вы получаете в конце</h2>
            <p className={`${styles.leadLight} lead`}>
              Баллы превращаются в уровень, мерч и бонус к физвоспитанию. Весь
              путь, от первой тренировки до выпуска, виден в личном кабинете.
            </p>
            <div className={styles.summaryActions}>
              <Link to="/profile" className={styles.btnPrimary}>
                В кабинет
              </Link>
              <a href="#levels-table" className={styles.btnGhost}>
                К шкале уровней
              </a>
            </div>
          </div>
          <figure className={styles.summaryPhoto}>
            <img
              src={athleteMedalsImg}
              alt="Спортсмен с медалями и золотым кубком"
              loading="lazy"
            />
          </figure>
        </div>
      </section>
    </div>
  );
};

export default LevelsPage;
