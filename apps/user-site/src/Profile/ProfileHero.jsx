import React, { useId, useMemo } from "react";
import { Link } from "react-router-dom";
import styles from "./ProfileHero.module.css";
import LionCrest from "./LionCrest";
import { lionStageForLevel } from "./lionStages";
import { Sparkle, ArrowRight } from "./tabs/icons";
import {
  pluralizePoints,
  formatBonus,
  getLevelTier,
  pointsToLevelText,
} from "./tabs/pointsUtils";

/*
 * HERO ЛИЧНОГО КАБИНЕТА — «карточка льва» по концепту v2.
 *
 * Линейный бар-дубль из шапки УДАЛЁН: его роль играет кольцо-прогресс
 * вокруг гербового льва. Прогресс уровня больше живёт в двух местах с
 * разными задачами и не дублирует сам себя:
 *
 *   ЗОНА A (сцена)   — «где я прямо сейчас»: герб + кольцо, заполнение =
 *                       доля lifetimePoints между minPoints текущего и
 *                       следующего уровня; заливка — градиент Level.color
 *                       текущего → следующего («к какому цвету идёшь»);
 *                       головка дуги — точка цвета следующего уровня.
 *                       В центре — настоящий герб-бейдж клуба на ТЕКУЩЕЙ
 *                       стадии взросления (LION_STAGES): львёнок растёт
 *                       вместе с баллами — newborn у новичка, полный
 *                       Сибирский лев на вершине программы.
 *                       Состояния: новичок (CTA-подпись вместо остатка),
 *                       середина пути (остаток в баллах), максимум
 *                       siberian (кольцо замкнуто, «до следующего» нет).
 *                       Доступность: role=progressbar + текстовый дубль.
 *   ЗОНА B (валюты)   — три валюты с иерархией, НЕ равные плитки:
 *                       lifetimePoints (главная, связана с кольцом,
 *                       правило — подписью прямо под числом),
 *                       totalPoints (зелёный = валюта/успех),
 *                       «Бонус к зачёту по физ-ре» (+N% уровня, семестр)
 *                       — отдельным блоком со своей рамкой.
 *   ЗОНА C (справка)  — группа / институт (перенос + title-тултип) /
 *                       «в клубе с» — компактной строкой, отдельно от
 *                       львиной идентичности (ПДн не в «сцене»).
 *   ЗОНА D (CTA)      — «Заработать баллы» один раз, рядом с остатком.
 *
 * Фон — мягкое радиальное свечение цветом Level.color за гербом +
 * полуконтур льва с градиентной маской; никаких диагональных полос.
 */

const fmt = (n) => Number(n || 0).toLocaleString("ru-RU");

const initialsOf = (user, fullName) => {
  const source = [user?.firstName, user?.lastName].filter(Boolean).join(" ");
  const parts = (source || fullName || "Пользователь")
    .split(/\s+/)
    .filter(Boolean);
  const first = parts[0]?.charAt(0).toUpperCase() || "";
  const second = parts[1]?.charAt(0).toUpperCase() || "";
  return first + second || "С";
};

const memberSince = (user) => {
  const raw = user?.createdAt;
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

/* Радиус/окружность кольца (viewBox 200×200). */
const RING_R = 88;
const RING_C = 2 * Math.PI * RING_R;

export const ProfileHero = ({
  user,
  userFullName,
  userGroup,
  userFaculty,
  userFacultyShort,
  currentLevel,
  nextLevel,
  allLevels,
  totalPoints,
  lifetimePoints,
  physEdBonus,
  physEdBonusSemester,
  semesterLabel,
  bonusPercent,
}) => {
  const levelColor = currentLevel?.color || "#003465";
  const nextColor = nextLevel?.color || levelColor;
  const tier = getLevelTier(currentLevel, allLevels);
  const isMax = !nextLevel;
  const isStart = !tier; // стартовая ступень «Регистрация в клубе»

  /* Доля пути внутри интервала текущая → следующая ступень. */
  const progress = useMemo(() => {
    if (!currentLevel) return 0;
    if (!nextLevel) return 1;
    const base = Number(currentLevel.minPoints) || 0;
    const target = Number(nextLevel.minPoints) || base;
    const span = Math.max(1, target - base);
    return Math.min(1, Math.max(0, (lifetimePoints - base) / span));
  }, [currentLevel, nextLevel, lifetimePoints]);

  const pct = Math.round(progress * 100);
  const left = nextLevel
    ? Math.max(0, Number(nextLevel.minPoints) - lifetimePoints)
    : 0;

  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gradId = `hero-ring-${uid}`;

  /* Герб в центре — стадия взросления текущего уровня (lionsib.svg). */
  const lionSrc = lionStageForLevel(currentLevel, allLevels);

  /* Головка дуги — точка на конце заполнения (цвет следующего уровня). */
  const head = (() => {
    if (progress <= 0 || progress >= 1) return null;
    const rad = ((-90 + progress * 360) * Math.PI) / 180;
    return {
      x: 100 + Math.cos(rad) * RING_R,
      y: 100 + Math.sin(rad) * RING_R,
    };
  })();

  const since = memberSince(user);

  return (
    <header
      className={styles.hero}
      style={{ "--level-color": levelColor, "--next-color": nextColor }}
    >
      {/* фон: радиальное свечение + полуконтур льва с маской */}
      <span className={styles.heroGlow} aria-hidden="true" />
      <span className={styles.heroEcho} aria-hidden="true">
        <LionCrest color={levelColor} size={360} outline />
      </span>

      <div className={styles.heroGrid}>
        {/* ── ЗОНА A: сцена — герб + кольцо-прогресс ─────────────────── */}
        <div className={styles.scene}>
          <div className={styles.ringBox}>
            <svg
              className={styles.ring}
              viewBox="0 0 200 200"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-label={
                isMax
                  ? "Достигнуто высшее звание клуба"
                  : `Прогресс до уровня «${nextLevel?.name || ""}»: ${pct}%`
              }
            >
              <defs>
                <linearGradient
                  id={gradId}
                  x1="0"
                  y1="0"
                  x2="1"
                  y2="1"
                  gradientUnits="objectBoundingBox"
                >
                  <stop offset="0%" stopColor={levelColor} />
                  <stop offset="100%" stopColor={nextColor} />
                </linearGradient>
              </defs>

              {/* трек — «остаток пути», нейтральный тон фона карточки */}
              <circle
                className={styles.ringTrack}
                cx="100"
                cy="100"
                r={RING_R}
                fill="none"
                strokeWidth="12"
              />

              {/* заполнение — градиент текущий → следующий уровень */}
              <circle
                className={`${styles.ringFill} ${isMax ? styles.ringFull : ""}`}
                cx="100"
                cy="100"
                r={RING_R}
                fill="none"
                stroke={`url(#${gradId})`}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={RING_C}
                strokeDashoffset={RING_C * (1 - progress)}
                transform="rotate(-90 100 100)"
              />

              {/* головка дуги — единственный подвижный акцент покоя */}
              {head && (
                <>
                  <circle
                    className={styles.ringHeadHalo}
                    cx={head.x}
                    cy={head.y}
                    r="11"
                    fill={nextColor}
                  />
                  <circle
                    className={styles.ringHead}
                    cx={head.x}
                    cy={head.y}
                    r="5.5"
                    fill={nextColor}
                  />
                </>
              )}
            </svg>

            {/* герб в центре: бейдж стадии льва — львёнок растёт с уровнем */}
            <span className={styles.ringLion}>
              <img
                className={styles.ringLionImg}
                src={lionSrc}
                alt=""
                aria-hidden="true"
                draggable={false}
                decoding="async"
              />
            </span>

            {/* максимум программы: почётные искры по кольцу */}
            {isMax && (
              <span className={styles.maxSparkles} aria-hidden="true">
                <Sparkle size={13} className={styles.maxSparkleA} />
                <Sparkle size={9} className={styles.maxSparkleB} />
                <Sparkle size={11} className={styles.maxSparkleC} />
              </span>
            )}
          </div>

          <p className={styles.stageKicker}>
            <span className={styles.stageDot} aria-hidden="true" />
            {isMax
              ? "Высшее звание"
              : isStart
                ? "Стартовая ступень"
                : `Ступень ${tier}`}
          </p>
          <h2 className={styles.levelName}>
            {currentLevel?.name || "Регистрация в клубе"}
          </h2>

          {isMax ? (
            <p className={styles.remain}>
              Высшее звание клуба — все ступени позади
            </p>
          ) : isStart ? (
            <p className={styles.remain}>
              Запишитесь на первое событие — первые баллы появятся в клубе
            </p>
          ) : (
            <p className={styles.remain}>
              {pointsToLevelText(left, nextLevel?.name)}
            </p>
          )}

          {/* ── ЗОНА D: единственная CTA — рядом с остатком ────────────── */}
          <Link to="/events" className={styles.cta}>
            Заработать баллы
            <ArrowRight size={14} />
          </Link>
        </div>

        {/* ── идентичность + ЗОНА B: валюты с иерархией ───────────────── */}
        <div className={styles.side}>
          <span className={styles.kicker}>Клуб «Сибирский лев» · ТПУ</span>
          <h1 className={styles.title}>Личный кабинет спортсмена</h1>

          <div className={styles.idRow}>
            <span className={styles.avatar} aria-hidden="true">
              {initialsOf(user, userFullName)}
            </span>
            <span className={styles.name}>{userFullName}</span>
            <span className={styles.pill}>Учащийся ТПУ</span>
          </div>

          <div className={styles.coins}>
            {/* главная валюта — определяет звание, связана с кольцом */}
            <div className={styles.coinMain}>
              <p className={styles.coinLabel}>
                Заработано всего
                <span
                  className={styles.coinHint}
                  title="Эта сумма двигает ваше звание"
                >
                  → двигает звание
                </span>
              </p>
              <p className={styles.coinValue}>
                {fmt(lifetimePoints)}
                <span className={styles.coinUnit}>
                  {pluralizePoints(lifetimePoints)}
                </span>
              </p>
              <p className={styles.coinRule}>
                Ступень определяется накопленными баллами — покупки её не
                снижают
              </p>
            </div>

            <div className={styles.coinRest}>
              {/* вторичная валюта — зелёный (валюта/успех) */}
              <div className={styles.coinWallet}>
                <p className={styles.coinLabel}>Доступно в магазине</p>
                <p className={`${styles.coinValue} ${styles.coinValueGreen}`}>
                  {fmt(totalPoints)}
                  <span className={styles.coinUnit}>
                    {pluralizePoints(totalPoints)}
                  </span>
                </p>
              </div>

              {/* третья валюта — отдельным блоком со своей рамкой/тоном */}
              <div className={styles.coinBonus}>
                <p className={styles.coinLabel}>
                  Бонус к зачёту по физ-ре
                  <span className={styles.percentChip}>+{bonusPercent}%</span>
                </p>
                <p className={styles.coinValue}>
                  {formatBonus(physEdBonus)}
                  <span className={styles.coinUnit}>
                    {pluralizePoints(Math.round(physEdBonus))}
                  </span>
                </p>
                <p className={styles.coinSub}>
                  {semesterLabel || "текущий семестр"}
                  {physEdBonusSemester > 0
                    ? ` · за семестр +${formatBonus(physEdBonusSemester)}`
                    : ""}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── ЗОНА C: академ-справка — компактно, отдельно от львиной сцены ── */}
      <dl className={styles.academic}>
        <div className={styles.academicItem}>
          <dt className={styles.academicLabel}>Группа</dt>
          <dd className={styles.academicValue}>{userGroup || "—"}</dd>
        </div>
        <div className={styles.academicItem} title={userFaculty || undefined}>
          <dt className={styles.academicLabel}>Институт</dt>
          <dd className={styles.academicValue}>
            {userFacultyShort || userFaculty || "—"}
          </dd>
        </div>
        {since && (
          <div className={styles.academicItem}>
            <dt className={styles.academicLabel}>В клубе с</dt>
            <dd className={styles.academicValue}>{since}</dd>
          </div>
        )}
      </dl>
    </header>
  );
};

export default ProfileHero;
