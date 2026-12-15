import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import styles from "./ProfileHero.module.css";
import LionSeal from "./LionSeal";
import { finishForLevel } from "./lionFinishes";
import { Sparkle } from "./tabs/icons";
import {
  pluralizePoints,
  formatBonus,
  getLevelTier,
  pointsToLevelText,
} from "./tabs/pointsUtils";

/*
 * HERO ЛИЧНОГО КАБИНЕТА — «карточка льва» (концепт v2, ревизия v4).
 *
 * Прогресс уровня живёт в кольце вокруг гербового льва:
 *   - ЗАЛИТАЯ дуга — ЧИСТЫЙ цвет текущей ступени (Level.color) +
 *     мягкое свечение дуги (drop-shadow в тот же цвет) — «пройденное
 *     светится», а не лежит краской;
 *   - ТРЕК — холодный серый средней плотности (#9AA8B8): остаток пути
 *     читается как расстояние, а не «почти пустое кольцо»;
 *   - старт дуги — 12 часов (от «где ты» вверх);
 *   - головка дуги — белое ядро с цветным ободком + мягкое гало;
 *   - процент — чипом ВНУТРИ кольца снизу: дуга и число связаны.
 *
 * СВЕЧЕНИЕ — статус карточки: ПЛОТНЫЙ нимб за диском герба (tight
 * radial, ≈1.16 диаметра, затухает в пределах медальона — не
 * page-wide wash). Канвас карточки холодный белый: уровень живёт в
 * медальоне (navy-диск + отделка льва цветом ступени), фон не
 * конкурирует с цветом. Тот же сигнал — у текущего узла тропы.
 *
 * В центре — медальон: ОДИН рычащий лев в отделке текущей ступени
 * (LION_FINISHES): гравировка на регистрации, дальше металлы, у
 * Сибирского — сталь + корона. Геометрия льва одна на всех ступенях:
 * рост несёт металл, а не форма.
 *
 * Валюты (ЗОНА B): lifetimePoints главная (правило подписью),
 * totalPoints — зелёный (= валюта), бонус физ-ры — отдельным блоком.
 * ЗОНА C — академ-справка; ЗОНА D — одна CTA. Доступность: role=
 * progressbar + текстовый дубль под кольцом.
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

/* Кольцо: viewBox 200×200, R = 84 → при 224 px на экране дуга ≈ 13 px. */
const RING_R = 84;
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
  /* Багфикс «пропали бонусы для физ-ры»: проп может не прийти, если
     ProfilePage/ProfileHero разного поколения (дизайн героя — владельца,
     обвязка данных — другая ревизия). Поэтому значения берём с фолбэками:
     сначала проп, затем одноимённые поля объекта пользователя (их отдают
     и GET /users, и GET /profile/me), у процента — ещё и поля уровня
     (camelCase и snake_case). Итог: блок «Бонус к зачёту по физ-ре»
     заполняется при любом раскладе обвязки.
     Проверки на null/undefined (а не || 0) позволяют отличить «0 баллов»
     от «данных нет». */
  const pickNum = (prop, ...candidates) => {
    const sources = [prop, ...candidates];
    for (const s of sources) {
      if (
        s !== undefined &&
        s !== null &&
        s !== "" &&
        Number.isFinite(Number(s))
      ) {
        return Number(s);
      }
    }
    return 0;
  };

  const physEdBonusValue = pickNum(
    physEdBonus,
    user?.physEdBonus,
    user?.phys_ed_bonus,
  );
  const physEdBonusSemesterValue = pickNum(
    physEdBonusSemester,
    user?.physEdBonusSemester,
    user?.phys_ed_bonus_semester,
  );
  const semesterLabelValue =
    semesterLabel ?? user?.semesterLabel ?? user?.semester_label ?? null;
  const bonusPercentValue = pickNum(
    bonusPercent,
    user?.physEdBonusPercent,
    user?.phys_ed_bonus_percent,
    currentLevel?.bonusPercent,
    currentLevel?.bonus_percent,
  );

  const levelColor = currentLevel?.color || "#003465";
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

  /* Головка дуги: на конце заполнения — белое ядро, цветной ободок. */
  const head = (() => {
    if (progress <= 0 || progress >= 1) return null;
    const rad = ((-90 + progress * 360) * Math.PI) / 180;
    return {
      x: 100 + Math.cos(rad) * RING_R,
      y: 100 + Math.sin(rad) * RING_R,
    };
  })();

  const since = memberSince(user);

  /* Медальон в центре — лев в ОТДЕЛКЕ текущей ступени на navy-диске. */
  const lionFinish = finishForLevel(currentLevel, allLevels);

  return (
    <header className={styles.hero} style={{ "--level-color": levelColor }}>
      {/* цветная кромка карточки — статус ступени (3 px сверху) */}
      <span className={styles.heroEdge} aria-hidden="true" />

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
              {/* трек — холодный серый: остаток пути = расстояние */}
              <circle
                className={styles.ringTrack}
                cx="100"
                cy="100"
                r={RING_R}
                fill="none"
                strokeWidth="12"
              />

              {/* заполнение — ЧИСТЫЙ цвет ТЕКУЩЕЙ ступени + свечение */}
              <circle
                className={`${styles.ringFill} ${isMax ? styles.ringFull : ""}`}
                cx="100"
                cy="100"
                r={RING_R}
                fill="none"
                stroke={levelColor}
                strokeWidth="12"
                strokeLinecap="round"
                strokeDasharray={RING_C}
                strokeDashoffset={RING_C * (1 - progress)}
                transform="rotate(-90 100 100)"
              />

              {/* головка дуги: белое ядро + ободок цветом ступени + гало */}
              {head && (
                <>
                  <circle
                    className={styles.ringHeadHalo}
                    cx={head.x}
                    cy={head.y}
                    r="10"
                    fill={levelColor}
                  />
                  <circle
                    className={styles.ringHead}
                    cx={head.x}
                    cy={head.y}
                    r="4.4"
                    fill="#ffffff"
                    stroke={levelColor}
                    strokeWidth="3"
                  />
                </>
              )}
            </svg>

            {/* медальон в центре: плотный нимб за navy-диском + лев в отделке */}
            <span className={styles.ringLion}>
              <span className={styles.ringLionBox}>
                <span className={styles.crestHalo} aria-hidden="true" />
                <LionSeal
                  className={styles.crest}
                  finish={lionFinish}
                  color={levelColor}
                  size={164}
                  fill
                />
              </span>
            </span>

            {/* процент — ВНУТРИ кольца снизу: дуга и число связаны */}
            {!isMax && <span className={styles.ringPct}>{pct}%</span>}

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
              <p className={styles.coinLabel}>Заработано всего</p>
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
                  <span className={styles.percentChip}>
                    +{bonusPercentValue}%
                  </span>
                </p>
                <p className={styles.coinValue}>
                  {formatBonus(physEdBonusValue)}
                  <span className={styles.coinUnit}>
                    {pluralizePoints(Math.round(physEdBonusValue))}
                  </span>
                </p>
                <p className={styles.coinSub}>
                  {semesterLabelValue || "текущий семестр"}
                  {physEdBonusSemesterValue > 0
                    ? ` · за семестр +${formatBonus(physEdBonusSemesterValue)}`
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
