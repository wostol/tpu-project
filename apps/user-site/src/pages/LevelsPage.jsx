import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./LevelsPage.module.css";
import useAuth from "../auth/useAuth";
import { apiRequest } from "../auth/apiClient";
import {
  LEVELS_FALLBACK,
  normalizeLevels,
  POINTS_MATRIX,
  EXTRA_BONUSES,
  PE_RULES,
} from "./levelsData";
import { pluralizePoints } from "../Profile/tabs/pointsUtils.js";

/*
Публичная страница «Правила и уровни» (/levels) — судейский протокол / устав:
лист документа (.sheet) на сером «столе» (.page), газетный разворот 62/38,
единственный CTA над сгибом, честный паспорт (счётчик связан с реестром
разделов), ровный ряд ступеней с метками на одном нижнем baseline, rail-шкала
(left% = minPoints / topThreshold * 100, не индекс), дискретный тон матрицы,
регламент двухколоночным потоком, колофон с фиксированной датой редакции.
Лист — единственный радиус-контейнер; внутри только линии, чипы и шкала.
Типографика трёх голосов: slab-дисплей / гротеск текста / моно для цифр.
Якоря футера сохранены: #levels-table, #how-to, #reglament-title.
Уровень считается по lifetimePoints (заработано за всё время), а не по
totalPoints (баланс): обмен баллов на мерч не понижает уровень.
*/

const fmt = (n) => Number(n || 0).toLocaleString("ru-RU");

/*
Реестр нумерованных разделов — единственный источник правды для паспорта.
Появится раздел 05: строка добавляется сюда, счётчик в паспорте меняется сам.
*/
const SECTIONS = [
  {
    id: "levels-table",
    index: "01",
    title: "Уровни программы",
    headingId: "levels-table-title",
  },
  {
    id: "how-to",
    index: "02",
    title: "Начисление баллов за события",
    headingId: "matrix-title",
  },
  {
    id: "pe",
    index: "03",
    title: "Зачёт по физическому воспитанию",
    headingId: "pe-title",
  },
  {
    id: "reglament-title",
    index: "04",
    title: "Регламент, краткая версия",
    headingId: "reglament-heading",
  },
];

/* Дата последней правки — фиксированная константа редакции, не системные часы:
   экран и распечатка одного документа обязаны совпадать. */
const REVISED_AT = "04.12.2026";

/* Контакт администрации из футера сайта; при смене адреса править здесь. */
const CONTACT_EMAIL = "sportclub@tpu.ru";
const CONTACT_HREF = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
  "Вопрос по правилам и уровням",
)}`;

/* Дискретный тон ячейки матрицы: низ / середина / верх относительно максимума. */
const cellToneClass = (value, max, styleMap) => {
  const n = Number(value) || 0;
  if (n <= 0) return "";
  if (n <= max / 3) return styleMap.cellLow;
  if (n <= (2 * max) / 3) return styleMap.cellMid;
  return styleMap.cellHigh;
};

/* Сдвиг подписи засечки: крайние пины прижимаются к кромкам рейки. */
const pinShift = (pct) => {
  if (pct <= 8) return "translateX(0)";
  if (pct >= 92) return "translateX(-100%)";
  return "translateX(-50%)";
};

const tickNote = (min) => (Number(min) > 0 ? `от ${fmt(min)}` : "старт");

const Section = ({ id, index, title, headingId, children }) => {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);

  /* единственный reveal: секция проявляется один раз при входе во вьюпорт */
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setShown(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.08 },
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);

  return (
    <section
      ref={ref}
      id={id}
      className={`${styles.section} ${shown ? styles.sectionShown : ""}`}
      aria-labelledby={headingId}
    >
      <span className={styles.sectionIndex} aria-hidden="true">
        {index}
      </span>
      <div className={styles.sectionBody}>
        <h2 id={headingId} className={styles.sectionTitle}>
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
};

const LevelsPage = () => {
  const { isAuthenticated, user } = useAuth();
  const [levels, setLevels] = useState(LEVELS_FALLBACK);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    apiRequest("/levels")
      .then((data) => {
        if (!alive) return;
        const normalized = normalizeLevels(data);
        if (normalized.length > 0) setLevels(normalized);
      })
      .catch(() => {
        /* публичные правила всегда заполнены — остаёмся на фолбэке */
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const sorted = useMemo(
    () => [...levels].sort((a, b) => Number(a.minPoints) - Number(b.minPoints)),
    [levels],
  );

  const earned = Number(user?.lifetimePoints ?? user?.totalPoints ?? 0);
  const currentLevel =
    [...sorted].reverse().find((l) => earned >= Number(l.minPoints)) ||
    sorted[0];
  const nextLevel = sorted.find((l) => Number(l.minPoints) > earned);
  const pointsNeeded = nextLevel ? Number(nextLevel.minPoints) - earned : 0;
  const topThreshold = Number(sorted[sorted.length - 1]?.minPoints ?? 0);
  const topBonus = Math.max(
    0,
    ...sorted.map((l) => Number(l?.bonusPercent ?? 0)),
  );

  const matrixMax = useMemo(
    () =>
      Math.max(
        1,
        ...POINTS_MATRIX.rows.flatMap((r) =>
          r.values.map((v) => Number(v) || 0),
        ),
      ),
    [],
  );

  /* позиция на шкале пропорциональна баллам: 0…верхний порог */
  const railPct = (value) =>
    topThreshold > 0
      ? Math.min(100, Math.max(0, (Number(value) / topThreshold) * 100))
      : 0;

  const railLabel = isAuthenticated
    ? nextLevel
      ? `Шкала прогресса: заработано ${fmt(earned)} из ${fmt(topThreshold)} баллов, до уровня «${nextLevel.name}» осталось ${fmt(pointsNeeded)} баллов`
      : `Шкала прогресса: заработано ${fmt(earned)} из ${fmt(topThreshold)} баллов, максимальный уровень достигнут`
    : `Шкала уровней от 0 до ${fmt(topThreshold)} баллов`;

  const currentPct =
    isAuthenticated && currentLevel ? railPct(currentLevel.minPoints) : null;
  const nextPct =
    isAuthenticated && nextLevel ? railPct(nextLevel.minPoints) : null;

  /* фактическая ширина рейки: подписи ближе 168px разносим в два яруса */
  const railRef = useRef(null);
  const [railWidth, setRailWidth] = useState(1000);

  useEffect(() => {
    if (loading) return undefined;
    const node = railRef.current;
    if (!node) return undefined;
    const measure = () =>
      setRailWidth(node.getBoundingClientRect().width || 1000);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [loading]);

  const railCrowded =
    currentPct !== null &&
    nextPct !== null &&
    ((nextPct - currentPct) / 100) * railWidth < 168;

  return (
    <div className={styles.page}>
      {/* лист документа — единственный радиус-контейнер маршрута */}
      <div className={styles.sheet}>
        {/* ---------- РАЗВОРОТ: слева титул и единственный CTA, справа паспорт ---------- */}
        <header className={styles.opening}>
          <div className={styles.openingMain}>
            <p className={styles.folio}>
              Программа лояльности спортклуба ТПУ «Сибирские львы»
            </p>
            <h1 className={styles.headline}>Правила и уровни</h1>
            <p className={styles.standfirst}>
              Как начисляются баллы за мероприятия, как растут уровни и что даёт
              бонус по физическому воспитанию: документ открыт для всех,
              делиться ссылкой можно без авторизации.
            </p>
            <div className={styles.actionRow}>
              <Link to="/events" className={styles.primaryBtn}>
                Перейти к мероприятиям
              </Link>
            </div>
          </div>

          <div className={styles.openingSide}>
            <dl className={styles.passport}>
              <div className={styles.passportRow}>
                <dt className={styles.passportTerm}>Разделов</dt>
                <dd className={styles.passportValue}>{SECTIONS.length}</dd>
              </div>
              <div className={styles.passportRow}>
                <dt className={styles.passportTerm}>Верхний порог</dt>
                <dd className={styles.passportValue}>{fmt(topThreshold)}</dd>
              </div>
              <div className={styles.passportRow}>
                <dt className={styles.passportTerm}>Макс. бонус</dt>
                <dd className={styles.passportValue}>+{topBonus}%</dd>
              </div>
              <div className={styles.passportRow}>
                <dt className={styles.passportTerm}>Доступ</dt>
                <dd
                  className={`${styles.passportValue} ${styles.passportValueText}`}
                >
                  без авторизации
                </dd>
              </div>
            </dl>

            {isAuthenticated && !loading && (
              <div className={styles.personal}>
                <p className={styles.personalLevel}>
                  Ваш уровень — <strong>«{currentLevel?.name}»</strong>
                </p>
                <p className={styles.personalDelta}>
                  {nextLevel ? (
                    <>
                      до «{nextLevel.name}» —{" "}
                      <strong>{fmt(pointsNeeded)}</strong>{" "}
                      {pluralizePoints(pointsNeeded)}
                    </>
                  ) : (
                    "максимальный уровень достигнут"
                  )}
                </p>
                <Link
                  to="/profile?tab=achievements"
                  className={styles.personalLink}
                >
                  Мой прогресс
                  <span className={styles.personalArrow} aria-hidden="true">
                    →
                  </span>
                </Link>
              </div>
            )}
          </div>
        </header>

        {/* ---------- 01. УРОВНИ: ровный ряд ступеней + честная шкала ---------- */}
        <Section {...SECTIONS[0]}>
          <p className={styles.lead}>
            Уровень присваивается автоматически, как только заработанная за всё
            время сумма достигает порога. Уровень сохраняется до конца обучения
            и не понижается при обмене баллов на товары.
          </p>

          <ol className={styles.levelRow} aria-busy={loading}>
            {loading
              ? [0, 1, 2, 3, 4, 5].map((i) => (
                  <li key={i} className={styles.step}>
                    <span className={styles.stepRule} aria-hidden="true" />
                    <div className={styles.stepInner}>
                      <span
                        className={styles.skeleton}
                        style={{ width: "70%" }}
                      />
                      <span
                        className={styles.skeleton}
                        style={{ width: "55%", height: 26 }}
                      />
                      <span
                        className={styles.skeleton}
                        style={{ width: "80%" }}
                      />
                    </div>
                  </li>
                ))
              : sorted.map((level) => {
                  const min = Number(level.minPoints);
                  const isCurrent =
                    isAuthenticated && currentLevel?.id === level.id;
                  const isDone = isAuthenticated && earned >= min && !isCurrent;
                  const isFuture = isAuthenticated && earned < min;
                  return (
                    <li
                      key={level.id}
                      className={[
                        styles.step,
                        isCurrent ? styles.stepCurrent : "",
                        isDone ? styles.stepDone : "",
                        isFuture ? styles.stepFuture : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      style={{ "--tier": level.color || "var(--steel)" }}
                    >
                      <span className={styles.stepRule} aria-hidden="true" />
                      <div className={styles.stepInner}>
                        <span className={styles.stepName}>{level.name}</span>
                        <span className={styles.stepThreshold}>
                          {fmt(min)}
                          <span className={styles.stepUnit}>баллов</span>
                        </span>
                        <span className={styles.stepBonus}>
                          +{Number(level.bonusPercent)}% к физ-ре
                        </span>
                        <span className={styles.stepPrize}>
                          {level.prize || "—"}
                        </span>
                        {isCurrent && (
                          <span className={styles.stepTag}>ваш уровень</span>
                        )}
                        {isDone && (
                          <span className={styles.stepTagDone}>пройден</span>
                        )}
                        {isFuture && (
                          <span className={styles.stepLeft}>
                            ещё <strong>{fmt(min - earned)}</strong>
                          </span>
                        )}
                      </div>
                    </li>
                  );
                })}
          </ol>

          {loading ? (
            <div className={styles.railSkeleton} aria-hidden="true">
              <span
                className={styles.skeleton}
                style={{ width: "100%", height: 8 }}
              />
            </div>
          ) : (
            <div
              className={[
                styles.railWrap,
                railCrowded ? styles.railWrapCrowded : "",
                !isAuthenticated ? styles.railWrapGuest : "",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              <div
                ref={railRef}
                className={styles.rail}
                role="img"
                aria-label={railLabel}
              >
                <span className={styles.railTrack} aria-hidden="true" />
                {sorted.map((level) => (
                  <span
                    key={level.id}
                    className={styles.railTick}
                    style={{ left: `${railPct(level.minPoints)}%` }}
                    title={`${level.name} · ${tickNote(level.minPoints)}`}
                    aria-hidden="true"
                  />
                ))}
                {isAuthenticated && (
                  <span
                    className={styles.railMarker}
                    style={{ left: `${railPct(earned)}%` }}
                    aria-hidden="true"
                  />
                )}
                {isAuthenticated && currentLevel && (
                  <span
                    className={styles.railPin}
                    style={{
                      left: `${currentPct}%`,
                      transform: pinShift(currentPct),
                    }}
                    aria-hidden="true"
                  >
                    {currentLevel.name}
                    <span className={styles.pinNote}>
                      {" "}
                      · {tickNote(currentLevel.minPoints)}
                    </span>
                  </span>
                )}
                {isAuthenticated && nextLevel && (
                  <span
                    className={`${styles.railPin} ${styles.railPinNext} ${railCrowded ? styles.railPinHigh : ""}`}
                    style={{
                      left: `${nextPct}%`,
                      transform: pinShift(nextPct),
                    }}
                    aria-hidden="true"
                  >
                    {nextLevel.name}
                    <span className={styles.pinNote}>
                      {" "}
                      · {tickNote(nextLevel.minPoints)}
                    </span>
                  </span>
                )}
              </div>
              <div className={styles.railLabels} aria-hidden="true">
                <span>0</span>
                <span>{fmt(topThreshold)}</span>
              </div>
            </div>
          )}
        </Section>

        {/* ---------- 02. ТАРИФНАЯ СЕТКА И НАДБАВКИ СТРОКАМИ ---------- */}
        <Section {...SECTIONS[1]}>
          <p className={styles.lead}>
            Сумма зависит от масштаба события и вашего результата. Роль
            «болельщик» и волонтёрство оцениваются по карточке каждого события.
          </p>

          <div className={styles.tableWrap}>
            <table className={styles.grid}>
              <caption className={styles.gridCaption}>
                Матрица начислений: тип события и результат, значения в баллах
              </caption>
              <thead>
                <tr>
                  <th scope="col">Тип события</th>
                  {POINTS_MATRIX.columns.map((col) => (
                    <th scope="col" key={col.key}>
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {POINTS_MATRIX.rows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row" className={styles.gridRowHead}>
                      {row.label}
                      <small className={styles.gridRowHint}>{row.hint}</small>
                    </th>
                    {row.values.map((v, i) => {
                      const n = Number(v) || 0;
                      const colLabel = POINTS_MATRIX.columns[i]?.label ?? "";
                      return (
                        <td
                          key={i}
                          className={`${styles.gridCell} ${cellToneClass(n, matrixMax, styles)} ${n <= 0 ? styles.cellZero : ""}`}
                          title={
                            n > 0
                              ? `${row.label} — ${colLabel}: ${fmt(n)} баллов`
                              : `${row.label} — ${colLabel}: не начисляется`
                          }
                        >
                          {n > 0 ? fmt(n) : "—"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className={styles.gridNote}>
            Пример: победа в университетском турнире даёт 90 баллов, призовое
            место на городском старте — 130 баллов.
          </p>

          <div className={styles.surcharge}>
            <h3 className={styles.surchargeTitle}>
              Надбавки к любой строке матрицы
            </h3>
            <p className={styles.surchargeLead}>
              Прибавляются к базовым баллам события и суммируются между собой.
            </p>
            <ul className={styles.surchargeList}>
              {EXTRA_BONUSES.map((b) => (
                <li key={b.key} className={styles.surchargeRow}>
                  <span className={styles.surchargeValue}>+{b.points}</span>
                  <span className={styles.surchargeBody}>
                    <strong className={styles.surchargeName}>{b.title}</strong>
                    <span className={styles.surchargeHint}>{b.hint}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Section>

        {/* ---------- 03. ЗАЧЁТ ПО ФИЗ-РЕ: нумерацию даёт сам контент («п.N») ---------- */}
        <Section {...SECTIONS[2]}>
          <p className={styles.lead}>
            Баллы за отдельные типы событий также засчитываются в дисциплину
            «Физическая культура и спорт».
          </p>

          <div className={styles.peGrid}>
            <div className={styles.peColumn}>
              <h3 className={styles.subTitle}>Что идёт в зачёт</h3>
              {/* role="list" явно: при list-style: none Safari/VoiceOver
                  снимают со списка семантику */}
              <ol className={styles.peList} role="list">
                {PE_RULES.countable.map((item) => (
                  <li key={item.point} className={styles.peItem}>
                    <span className={styles.peText}>
                      <strong className={styles.pePoint}>{item.point}</strong>{" "}
                      {item.text}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <div className={styles.peColumn}>
              <h3 className={styles.subTitle}>Как считается</h3>
              <dl className={styles.peRules}>
                <div className={styles.peRule}>
                  <dt className={styles.peRuleTerm}>Проценты по уровням</dt>
                  <dd className={styles.peRuleText}>
                    Бонус к регламентным баллам физ-ры растёт с уровнем: от +2%
                    на уровне «Регистрация в клубе» до +20% у «Сибирского льва»,
                    см. раздел 01.
                  </dd>
                </div>
                <div className={styles.peRule}>
                  <dt className={styles.peRuleTerm}>Округление до 0,5</dt>
                  <dd className={styles.peRuleText}>{PE_RULES.rounding}.</dd>
                </div>
                <div className={styles.peRule}>
                  <dt className={styles.peRuleTerm}>Фиксация при начислении</dt>
                  <dd className={styles.peRuleText}>
                    {PE_RULES.fixitation ?? PE_RULES.fixation}.
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </Section>

        {/* ---------- 04. РЕГЛАМЕНТ: документ потоком, без коробки ---------- */}
        <Section {...SECTIONS[3]}>
          <p className={styles.lead}>
            Краткая версия охватывает начисления, уровни, списания и спорные
            ситуации и действует для всех участников программы. Полный текст
            регламента с приложениями предоставляется администрацией спортклуба
            по запросу.
          </p>

          <div className={styles.charter}>
            <div className={styles.charterGroup}>
              <h3 className={styles.charterTitle}>Начисление баллов</h3>
              <p className={styles.clause}>
                1.1. Баллы начисляются организатором события после подтверждения
                участия: для участников по матрице из раздела 02, для
                болельщиков и волонтёров по значению, указанному в карточке
                события.
              </p>
              <p className={styles.clause}>
                1.2. Дополнительные бонусы начисляются при наличии
                подтверждающей роли: «капитан» в заявке, решение жюри о
                номинации, приказ о зачислении в сборную ТПУ.
              </p>
              <p className={styles.clause}>
                1.3. Начисления отображаются во вкладке «Баллы» личного кабинета
                в течение суток после события.
              </p>
            </div>
            <div className={styles.charterGroup}>
              <h3 className={styles.charterTitle}>Уровни и награды</h3>
              <p className={styles.clause}>
                2.1. Уровень пересчитывается автоматически при каждом изменении
                заработанной суммы; новый уровень открывает приз и повышенный
                бонус к физ-ре.
              </p>
              <p className={styles.clause}>
                2.2. Приз уровня выдаётся спортклубом ТПУ; порядок получения
                указывается в уведомлении о достижении уровня.
              </p>
            </div>
            <div className={styles.charterGroup}>
              <h3 className={styles.charterTitle}>Списание баллов</h3>
              <p className={styles.clause}>
                3.1. Баллы обмениваются на товары магазина спортклуба во вкладке
                «Заказы». Обмен на деньги и перевод между аккаунтами не
                допускается.
              </p>
              <p className={styles.clause}>
                3.2. При отмене заказа баллы возвращаются на баланс в полном
                объёме.
              </p>
            </div>
            <div className={styles.charterGroup}>
              <h3 className={styles.charterTitle}>Спорные ситуации</h3>
              <p className={styles.clause}>
                4.1. Вопросы по начислениям принимаются через администрацию
                спортклуба ТПУ; решение о начислении принимает спортклуб на
                основании протоколов событий.
              </p>
            </div>
          </div>
        </Section>

        {/* ---------- КОЛОФОН ДОКУМЕНТА: доверие и обратная связь, не воронка ---------- */}
        <footer className={styles.colophon}>
          <p className={styles.colophonMeta}>
            Редакция от {REVISED_AT} · версия 1.0
          </p>
          {/* PDF не публикуется: полный текст с приложениями выдаёт
              администрация по запросу — см. подводку раздела 04. */}
          <a className={styles.colophonLink} href={CONTACT_HREF}>
            Задать вопрос администрации
          </a>
        </footer>
      </div>
    </div>
  );
};

export default LevelsPage;
