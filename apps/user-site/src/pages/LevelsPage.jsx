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

  Тексты вкладок «За что дают баллы» больше не содержат захардкоженных
  чисел: они собираются из той же матрицы, что показана выше, — иначе
  страница снова стала бы вторым источником правды.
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

/* Квадратные миниатюры призов для таблицы уровней — по порядку порогов. */
const LEVEL_THUMBS = [
  medalClubImg,
  prizePenImg,
  prizeNotebookImg,
  prizeBottleImg,
  prizeTshirtImg,
  prizeHoodieImg,
];

/* Вкладки «За что дают баллы»: tier привязывает вкладку к строке матрицы. */
const EARN_TABS = [
  { key: "trainings", icon: "dumbbell", title: "Тренировки", tier: "dorm" },
  { key: "matches", icon: "whistle", title: "Матчи и турниры", tier: "univ" },
  { key: "events", icon: "city", title: "События", tier: "top" },
  { key: "prizes", icon: "medal", title: "Призовые места", tier: null },
  { key: "extra", icon: "plus", title: "Дополнительно", tier: null },
];

const FAQ_ITEMS = [
  {
    q: "Как проверить свой баланс?",
    a: "Баланс, уровень и история начислений хранятся в личном кабинете на вкладке «Баллы». Обновляем в течение двух дней после события.",
  },
  {
    q: "Можно ли потерять уровень?",
    a: "Нет. Уровень присваивается по накопленной за всё время сумме баллов и не понижается, даже если вы обменяли баллы на приз. Бонус к физ-ре тоже сохраняется.",
  },
  {
    q: "Кто начисляет баллы?",
    a: "Организатор события после подтверждения участия, по матрице начислений из этого регламента. Спорные случаи решает спортклуб на основании протоколов событий.",
  },
  {
    q: "Как работает бонус к физре?",
    a: "Баллы с мероприятий дублируются в баллы по физической культуре. Процент зависит от уровня и фиксируется в момент начисления. Итоговый бонус за семестр округляется до 0,5 балла.",
  },
  {
    q: "Что делать, если баллы не пришли?",
    a: "Напишите в сообщество клуба во ВКонтакте: проверим протокол события и доначислим в течение двух дней.",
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

/* Состояния загрузки/ошибки самодостаточны: не зависят от module.css,
   которого может не быть под рукой при правке страницы. */
const stateBox = {
  border: "1.5px dashed #d6dae0",
  borderRadius: 14,
  background: "#f8fafc",
  padding: "26px 22px",
  textAlign: "center",
  color: "#5b6b80",
  fontSize: 14.5,
  lineHeight: 1.55,
};
const stateTitle = {
  display: "block",
  color: "#003466",
  fontSize: 16,
  fontWeight: 700,
  marginBottom: 6,
};
const retryBtn = {
  marginTop: 14,
  padding: "10px 18px",
  borderRadius: 10,
  border: "none",
  background: "#003466",
  color: "#fff",
  fontSize: 14.5,
  fontWeight: 600,
  fontFamily: "inherit",
  cursor: "pointer",
};
const skelLine = (w, h = 14) => ({
  height: h,
  width: w,
  borderRadius: 7,
  background: "linear-gradient(90deg,#eef2f7 25%,#f8fbfe 50%,#eef2f7 75%)",
  backgroundSize: "200% 100%",
  animation: "levelsSkel 1.3s linear infinite",
});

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
  const [earnTab, setEarnTab] = useState(0);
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

  /* Текст вкладки собирается из живой матрицы — без вторых копий чисел. */
  const earnText = useMemo(() => {
    const tab = EARN_TABS[earnTab];
    const row = tab.tier ? rows.find((r) => r.key === tab.tier) : null;
    const named = (resultKey) => {
      const idx = cols.findIndex((c) => c.key === resultKey);
      if (idx < 0 || !row) return null;
      const value = row.values[idx];
      return value == null
        ? null
        : `${cols[idx].label.toLowerCase()} — ${value}`;
    };

    if (row) {
      const parts = ["participation", "prize", "winner"]
        .map(named)
        .filter(Boolean);
      if (parts.length === 0) {
        return `Для масштаба «${row.label}» правила начисления пока не заданы организатором. Актуальные значения всегда видны в матрице выше.`;
      }
      return `${row.label}: ${parts.join(", ")} баллов. Значения берутся из матрицы начислений и обновляются вместе с ней.`;
    }

    if (tab.key === "prizes") {
      const nomination = EXTRA_BONUSES.find((b) => b.key === "nomination");
      return `Призёры и победители получают повышенные баллы по матрице начислений. Индивидуальные номинации — MVP, лучший бомбардир, «открытие турнира» — добавляют +${
        nomination?.points ?? 0
      } сверху базового значения.`;
    }

    const list = EXTRA_BONUSES.map(
      (b) => `${b.title.toLowerCase()} +${b.points}`,
    ).join(", ");
    return `Надбавки прибавляются к любой строке матрицы и суммируются между собой: ${list}. Баллы приходят в течение 48 часов после события.`;
  }, [earnTab, rows, cols]);

  const earnPrimary = earnTab >= 3 ? "Матрица баллов" : "Записаться";
  const earnSecondary = earnTab >= 3 ? "Уровни" : "Расписание";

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
              fetchpriority="high"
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
                Ступени программы, верхний порог, максимум бонуса и отсутствие
                барьеров для входа.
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
                <b className="num">0</b>
                <span>барьеров для входа</span>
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
              Порог, бонус к физ-ре и приз за переход — из справочника уровней
              клуба.
            </p>
          </div>

          {status === "loading" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} style={skelLine("100%", 44)} />
              ))}
            </div>
          )}

          {status === "error" && (
            <div style={stateBox} role="alert">
              <b style={stateTitle}>Шкала уровней недоступна</b>
              {errorText}. Данные приходят из справочника клуба — подставлять
              выдуманные пороги мы не будем.
              <div>
                <button type="button" style={retryBtn} onClick={reload}>
                  Повторить загрузку
                </button>
              </div>
            </div>
          )}

          {status === "ready" && sorted.length === 0 && (
            <div style={stateBox}>
              <b style={stateTitle}>Справочник уровней пуст</b>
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
              Выберите масштаб события и результат: пересечение покажет баллы.
              Надбавки прибавляются к базовым и суммируются между собой.
            </p>
          </div>

          {matrixStatus === "loading" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {[0, 1, 2, 3].map((i) => (
                <div key={i} style={skelLine("100%", 56)} />
              ))}
            </div>
          )}

          {matrixStatus === "error" && (
            <div style={stateBox} role="alert">
              <b style={stateTitle}>Матрица начислений недоступна</b>
              Правила приходят из справочника клуба. Показать «примерные»
              значения нельзя — они разойдутся с реальным начислением.
              <div>
                <button type="button" style={retryBtn} onClick={reload}>
                  Повторить загрузку
                </button>
              </div>
            </div>
          )}

          {matrixStatus === "ready" && !hasMatrix && (
            <div style={stateBox}>
              <b style={stateTitle}>Правила начисления ещё не заданы</b>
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
                                  style={{
                                    display: "block",
                                    fontSize: 10,
                                    fontWeight: 700,
                                    letterSpacing: ".06em",
                                    textTransform: "uppercase",
                                    color: "#28be46",
                                    marginTop: 2,
                                  }}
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
                    Для этой пары правило не задано — базовые баллы не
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
        </div>
      </section>

      {/* ========== ЗА ЧТО ДАЮТ БАЛЛЫ ========== */}
      <section className={styles.earn} aria-labelledby="earn-title">
        <div className="container">
          <div className={styles.head}>
            <h2 id="earn-title">За что дают баллы</h2>
            <p className="lead">
              Все виды активности, от клубных тренировок до городских стартов.
              Баллы приходят в течение 48 часов после события.
            </p>
          </div>
          <div className={styles.earnBody}>
            <ul
              className={styles.earnTabs}
              role="tablist"
              aria-label="Виды активности"
              aria-orientation="vertical"
            >
              {EARN_TABS.map((tab, index) => (
                <li
                  key={tab.key}
                  role="presentation"
                  className={styles.earnTabItem}
                >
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
                      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
                      e.preventDefault();
                      const dir = e.key === "ArrowDown" ? 1 : -1;
                      const next =
                        (earnTab + dir + EARN_TABS.length) % EARN_TABS.length;
                      setEarnTab(next);
                      const list = e.currentTarget
                        .closest('[role="tablist"]')
                        ?.querySelectorAll('[role="tab"]');
                      list?.[next]?.focus();
                    }}
                  >
                    {tab.title}
                  </button>
                </li>
              ))}
            </ul>
            <div
              className={styles.earnPanel}
              role="tabpanel"
              id="earn-panel"
              aria-labelledby={`earn-tab-${earnTab}`}
            >
              <div className={styles.earnPanelHead}>
                <span className={styles.earnIcon} aria-hidden="true">
                  <EarnIcon name={EARN_TABS[earnTab].icon} />
                </span>
                <h3 className={styles.earnPanelTitle}>
                  {EARN_TABS[earnTab].title}
                </h3>
              </div>
              <p className={styles.earnPanelText}>{earnText}</p>
              <div className={styles.earnActions}>
                <Link
                  to={earnTab >= 3 ? "/levels#how-to" : "/events"}
                  className={styles.btnOutline}
                >
                  {earnPrimary}
                </Link>
                <a
                  href={earnTab >= 3 ? "#levels-table" : "#how-to"}
                  className={styles.earnLink}
                >
                  {earnSecondary}
                </a>
              </div>
            </div>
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
              Анонсы мероприятий и обновления регламента публикуем в сообществе
              клуба во ВКонтакте. Без спама, отписка в один клик.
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
                Ответы на частые вопросы о баллах, уровнях и призах. Документ
                открыт для всех: ссылкой можно делиться без авторизации.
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

          <div className={styles.peCard}>
            <h3>Зачёт по физическому воспитанию</h3>
            <p className={styles.peLead}>
              Баллы за отдельные типы событий также засчитываются в дисциплину
              «Физическая культура и спорт». В матрице выше такие правила
              помечены отметкой «физ-ра».
            </p>
            <ul className={styles.peList} role="list">
              {PE_RULES.countable.map((item) => (
                <li key={item.point} className={styles.peItem}>
                  <strong className={styles.pePoint}>{item.point}</strong>
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>
            <p className={styles.peNote}>
              {PE_RULES.rounding}. {PE_RULES.fixation}.
            </p>
          </div>

          <div className={styles.ask}>
            <div className={styles.askText}>
              <h3>Остались вопросы?</h3>
              <p className={styles.askLead}>
                Пишите в сообщество клуба: отвечаем в течение дня.
              </p>
            </div>
            <a
              href="https://vk.com/sib_lions"
              target="_blank"
              rel="noreferrer noopener"
              className={styles.btnOutline}
            >
              Написать во ВКонтакте
            </a>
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

/* Иконки вкладок — инлайн-SVG, цвет currentColor. */
const EarnIcon = ({ name }) => {
  const paths = {
    dumbbell: <path d="M6.5 6.5v11M17.5 6.5v11M3 9v6M21 9v6M6.5 12h11" />,
    whistle: (
      <>
        <path d="M12 3v3M12 18v3M4.2 7.2l2.1 2.1M17.7 14.7l2.1 2.1M3 12h3M18 12h3" />
        <circle cx="12" cy="12" r="4.5" />
      </>
    ),
    city: (
      <path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h.01M9 12h.01M9 15h.01M15 9h.01M15 12h.01M15 15h.01" />
    ),
    medal: (
      <>
        <circle cx="12" cy="14" r="5.5" />
        <path d="M12 12.5l.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3zM8.5 8.5L7 4l5 2.5L17 4l-1.5 4.5" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
  };
  return (
    <svg
      width="40"
      height="40"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.plus}
    </svg>
  );
};

export default LevelsPage;
