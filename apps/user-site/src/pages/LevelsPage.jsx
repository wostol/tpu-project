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
Публичная страница «Правила и уровни» (/levels) — протокол программы,
свёрстанный как судейская ведомость / устав, а не лендинг: один CTA над
сгибом, газетный разворот с паспортом документа справа, ровный ряд
ступеней с честной шкалой прогресса (позиция засечек и маркера
пропорциональна баллам: left% = minPoints / topThreshold * 100, не
индекс), дискретный тон матрицы, регламент потоком в две колонки и
колофон вместо повторного CTA. Ноль псевдографиков и коробок-в-коробке.
Якоря для ссылок футера сохранены: #levels-table, #how-to, #reglament-title.
Уровень считается по lifetimePoints (заработано за всё время), а не по
totalPoints (баланс): обмен баллов на мерч не понижает уровень.
*/

const fmt = (n) => Number(n || 0).toLocaleString("ru-RU");

/* Паспорт документа: фактическое число нумерованных разделов (01–04). */
const DOC_SECTIONS = 4;

/* Дата редакции пересчитывается из системных часов (формат РФ), чтобы не
   протухла к сдаче; при финализации документа заменить фиксированной датой. */
const REVISED_AT = new Date().toLocaleDateString("ru-RU", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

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
  /* если текущая и следующая засечки ближе 18% ширины, подписи идут в два яруса */
  const railCrowded =
    currentPct !== null && nextPct !== null && nextPct - currentPct < 18;

  return (
    <div className={styles.page}>
      {/* ---------- РАЗВОРОТ: слева заголовок и единственный CTA, справа паспорт ---------- */}
      <header className={styles.opening}>
        <div className={styles.openingMain}>
          <p className={styles.folio}>
            Программа лояльности спортклуба ТПУ «Сибирские львы»
          </p>
          <h1 className={styles.headline}>Правила и уровни</h1>
          <p className={styles.standfirst}>
            Как начисляются баллы за мероприятия, как растут уровни и что даёт
            бонус по физическому воспитанию: документ открыт для всех, делиться
            ссылкой можно без авторизации.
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
              <dt className={styles.passportTerm}>Титул</dt>
              <dd className={styles.passportValue}>Правила и уровни</dd>
            </div>
            <div className={styles.passportRow}>
              <dt className={styles.passportTerm}>Разделов</dt>
              <dd className={styles.passportValue}>{DOC_SECTIONS}</dd>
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
              <dd className={styles.passportValue}>без авторизации</dd>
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
                    до «{nextLevel.name}» — <strong>{fmt(pointsNeeded)}</strong>{" "}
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
                Мой прогресс →
              </Link>
            </div>
          )}
        </div>
      </header>

      {/* ---------- 01. УРОВНИ: ровный ряд ступеней + честная шкала ---------- */}
      <Section
        id="levels-table"
        index="01"
        title="Уровни программы"
        headingId="levels-table-title"
      >
        <p className={styles.lead}>
          Уровень присваивается автоматически, как только заработанная за всё
          время сумма достигает порога. Уровень сохраняется до конца обучения и
          не понижается при обмене баллов на товары.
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
                        {level.prize || "Приз не предусмотрен"}
                      </span>
                      {isCurrent && (
                        <span className={styles.stepTag}>ваш уровень</span>
                      )}
                      {isDone && (
                        <span className={styles.stepTagDone}>пройден</span>
                      )}
                      {isFuture && (
                        <span className={styles.stepLeft}>
                          ещё {fmt(min - earned)}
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
            className={`${styles.railWrap} ${railCrowded ? styles.railWrapCrowded : ""}`}
          >
            <div className={styles.rail} role="img" aria-label={railLabel}>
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
                  {currentLevel.name} · {tickNote(currentLevel.minPoints)}
                </span>
              )}
              {isAuthenticated && nextLevel && (
                <span
                  className={`${styles.railPin} ${railCrowded ? styles.railPinHigh : ""}`}
                  style={{
                    left: `${nextPct}%`,
                    transform: pinShift(nextPct),
                  }}
                  aria-hidden="true"
                >
                  {nextLevel.name} · {tickNote(nextLevel.minPoints)}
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
      <Section
        id="how-to"
        index="02"
        title="Начисление баллов за события"
        headingId="matrix-title"
      >
        <p className={styles.lead}>
          Сумма зависит от масштаба события и вашего результата. Роль
          «болельщик» и волонтёрство оцениваются по карточке каждого события.
          Тон ячейки дискретный — низкий, средний, высокий, — но величина всегда
          первична и читается числом.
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
                  {row.values.map((v, i) => (
                    <td
                      key={i}
                      className={`${styles.gridCell} ${cellToneClass(v, matrixMax, styles)}`}
                    >
                      {v}
                    </td>
                  ))}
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

      {/* ---------- 03. ЗАЧЁТ ПО ФИЗ-РЕ: единственный счётчик — «п.N» из данных ---------- */}
      <Section
        id="pe"
        index="03"
        title="Зачёт по физическому воспитанию"
        headingId="pe-title"
      >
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
                  Бонус к регламентным баллам физ-ры растёт с уровнем: от +2% на
                  уровне «Регистрация в клубе» до +20% у «Сибирского льва», см.
                  лестницу уровней выше.
                </dd>
              </div>
              <div className={styles.peRule}>
                <dt className={styles.peRuleTerm}>Округление до 0,5</dt>
                <dd className={styles.peRuleText}>{PE_RULES.rounding}.</dd>
              </div>
              <div className={styles.peRule}>
                <dt className={styles.peRuleTerm}>Фиксация при начислении</dt>
                <dd className={styles.peRuleText}>{PE_RULES.fixation}.</dd>
              </div>
            </dl>
          </div>
        </div>
      </Section>

      {/* ---------- 04. РЕГЛАМЕНТ: документ потоком, без коробки ---------- */}
      <Section
        id="reglament-title"
        index="04"
        title="Регламент, краткая версия"
        headingId="reglament-heading"
      >
        <p className={styles.lead}>
          Регламент опубликован обычным текстом, чтобы он был доступен
          скринридерам и не требовал скачивания PDF.
        </p>
        <div className={styles.charter}>
          <div className={styles.charterGroup}>
            <h3 className={styles.charterTitle}>Начисление баллов</h3>
            <p className={styles.clause}>
              1.1. Баллы начисляются организатором события после подтверждения
              участия: для участников по матрице из раздела 02, для болельщиков
              и волонтёров по значению, указанному в карточке события.
            </p>
            <p className={styles.clause}>
              1.2. Дополнительные бонусы начисляются при наличии подтверждающей
              роли: «капитан» в заявке, решение жюри о номинации, приказ о
              зачислении в сборную ТПУ.
            </p>
            <p className={styles.clause}>
              1.3. Начисления отображаются во вкладке «Баллы» личного кабинета в
              течение суток после события.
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
        {/* при появлении файла регламента добавить строку:
            <a className={styles.colophonLink} href="/reglament.pdf">Скачать регламент (PDF)</a> */}
        <a className={styles.colophonLink} href="#footer-contacts">
          Задать вопрос администрации
        </a>
      </footer>
    </div>
  );
};

export default LevelsPage;
