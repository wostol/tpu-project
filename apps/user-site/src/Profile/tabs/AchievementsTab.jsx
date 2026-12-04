import React, { useMemo } from "react";
import { Link } from "react-router-dom";
import styles from "./ProfileTabs.module.css";
import { useProfileData } from "../ProfileDataContext";
import { pluralizePoints, getLevelTier } from "./pointsUtils";
import {
  Trophy,
  Medal,
  Star,
  Users,
  Heart,
  ShoppingBag,
  Calendar,
  Clock,
  ArrowUpRight,
} from "./icons";

/*
 * Вкладка «Достижения» — личная витрина в духе Steam:
 *   1. ЛЕСТНИЦА УРОВНЕЙ — горизонтальный трек ступеней с соединителями.
 *      Пройденные = заполнены level.color, текущая = приподнята, заблоки-
 *      рованные = пунктирный контур + дельта «+N до уровня». Приз и бонус
 *      к физ-ре инлайново. На мобильной — вертикальная.
 *   2. ПОЛКА ТРОФЕЕВ — плитки: полученные = цветная иконка на навигационном
 *      фоне с зелёной каёмкой, неполученные = гравировка той же иконки на
 *      бумаге. Никакого замка-эмодзи: иконки берутся из локальной карты
 *      по id/ключевым словам заголовка, фолбэк — монограмма из первой
 *      буквы. Ховер раскрывает описание. Шапка: «Получено X из Y» + мини-бар.
 *   3. МОСТ К /levels — тихая текстовая ссылка внизу.
 *
 * Уровень считается по lifetimePoints (накопленный итог), не по totalPoints.
 */

/* ---- карта иконок ачивок по id ---- */
const ACHIEVEMENT_ICON_BY_ID = {
  active_participant: Users,
  active: Users,
  participant: Users,
  excellent: Medal,
  scholar: Medal,
  star: Star,
  star_of_month: Star,
  leader: Trophy,
  captain: Users,
  team: Users,
  winner: Trophy,
  champion: Trophy,
  tournament: Trophy,
  fan: Heart,
  loyal: Heart,
  shopper: ShoppingBag,
  early: Clock,
  regular: Calendar,
};

/* резолвер: id → ключевое слово в title → фолбэк монограмма.
   Никогда не возвращает emoji из API. */
const resolveAchievementIcon = (ach) => {
  if (!ach) return null;
  const idKey = String(ach.slug || ach.key || ach.id || "").toLowerCase();
  if (ACHIEVEMENT_ICON_BY_ID[idKey]) return ACHIEVEMENT_ICON_BY_ID[idKey];

  const t = String(ach.title || "").toLowerCase();
  if (/активн|участ|посещ|команд|капитан/.test(t)) return Users;
  if (/отлич|учеб|академ|знани/.test(t)) return Medal;
  if (/звезд|лучш|месяц/.test(t)) return Star;
  if (/лидер|курс|поток|побед|чемпион|турнир/.test(t)) return Trophy;
  if (/болельщик|фанат|верн|предан/.test(t)) return Heart;
  if (/покуп|магазин|мерч/.test(t)) return ShoppingBag;
  if (/ранний|первый|скор/.test(t)) return Clock;
  if (/регуляр|постоян|традиц/.test(t)) return Calendar;
  return null;
};

const firstLetter = (title) => {
  const t = String(title || "").trim();
  if (!t) return "?";
  return t.charAt(0).toUpperCase();
};

const formatPoints = (n) => Number(n).toLocaleString("ru-RU");

const AchievementsTab = () => {
  const { lifetimePoints, currentLevel, allLevels, achievements } =
    useProfileData();

  const levels = useMemo(
    () =>
      [...(Array.isArray(allLevels) ? allLevels : [])]
        .filter((l) => Number.isFinite(Number(l?.minPoints)))
        .sort((a, b) => Number(a.minPoints) - Number(b.minPoints)),
    [allLevels],
  );

  const achievementsList = Array.isArray(achievements) ? achievements : [];

  const shelfStats = useMemo(() => {
    const total = achievementsList.length;
    const earned = achievementsList.filter((a) => a.achieved).length;
    const pct = total === 0 ? 0 : Math.round((earned / total) * 100);
    return { total, earned, pct };
  }, [achievementsList]);

  return (
    <div className={styles.achievementsTab}>
      {/* 1. ЛЕСТНИЦА УРОВНЕЙ */}
      <section aria-label="Лестница уровней программы">
        <div className={styles.sectionHeader}>
          <div>
            <h2 className={styles.sectionTitle}>Лестница уровней</h2>
            <p className={styles.sectionSub}>
              {lifetimePoints.toLocaleString("ru-RU")}{" "}
              {pluralizePoints(lifetimePoints)} заработано за всё время — это
              определяет вашу ступень
            </p>
          </div>
        </div>

        <div className={styles.ladderWrap}>
          <div
            className={styles.ladderTrack}
            role="list"
            aria-label="Уровни программы по возрастанию порогов"
          >
            {levels.map((level, index) => {
              const min = Number(level?.minPoints) || 0;
              const bonus = Number(level?.bonusPercent) || 0;
              const isCompleted = lifetimePoints >= min;
              const isCurrent = currentLevel?.id === level?.id;
              const isLocked = !isCompleted && !isCurrent;
              const tier = getLevelTier(level, levels);
              const delta = Math.max(0, min - lifetimePoints);
              const color = level?.color || "#003465";

              const stepClass = isCurrent
                ? `${styles.ladderStep} ${styles.ladderStepCurrent}`
                : isCompleted
                  ? `${styles.ladderStep} ${styles.ladderStepCompleted}`
                  : `${styles.ladderStep} ${styles.ladderStepLocked}`;

              const markStyle = isCompleted
                ? {
                    background: color,
                    borderColor: color,
                    color: "#ffffff",
                  }
                : undefined;

              return (
                <div
                  key={level?.id ?? index}
                  className={stepClass}
                  role="listitem"
                >
                  <div className={styles.ladderMarkRow}>
                    <span
                      className={styles.ladderMark}
                      style={markStyle}
                      aria-hidden="true"
                    >
                      {tier || "·"}
                    </span>
                    <span
                      className={`${styles.ladderStatusText} ${
                        isCurrent ? styles.ladderStatusTextCurrent : ""
                      } ${isCompleted ? styles.ladderStatusTextDone : ""}`}
                    >
                      {isCurrent
                        ? "Текущий"
                        : isCompleted
                          ? "Пройден"
                          : "Заблокирован"}
                    </span>
                  </div>
                  <h3 className={styles.ladderName}>
                    {level?.name || `Уровень ${index + 1}`}
                  </h3>
                  <p className={styles.ladderPoints}>
                    от {formatPoints(min)} {pluralizePoints(min)}
                  </p>
                  <span className={styles.ladderBonus}>+{bonus}% к физ-ре</span>
                  {level?.prize && (
                    <span className={styles.ladderPrize}>
                      Приз: {level.prize}
                    </span>
                  )}
                  {isLocked && delta > 0 && (
                    <span className={styles.ladderDelta}>
                      +{formatPoints(delta)} до уровня
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. ПОЛКА ТРОФЕЕВ */}
      <section aria-label="Личные достижения">
        <div className={styles.shelfHeader}>
          <div>
            <h2 className={styles.sectionTitle}>Полка трофеев</h2>
            <p className={styles.shelfCounter}>
              Получено{" "}
              <span className={styles.shelfCounterStrong}>
                {shelfStats.earned}
              </span>{" "}
              из{" "}
              <span className={styles.shelfCounterStrong}>
                {shelfStats.total}
              </span>
            </p>
          </div>
          <div
            className={styles.shelfBar}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={shelfStats.pct}
            aria-label={`Получено ${shelfStats.earned} из ${shelfStats.total} достижений`}
          >
            <div
              className={styles.shelfBarFill}
              style={{ width: `${shelfStats.pct}%` }}
            />
          </div>
        </div>

        {achievementsList.length === 0 ? (
          <p className={styles.emptyText}>
            Список личных достижений появится здесь, как только бэкенд начнёт их
            отдавать. Пока — лестница уровней выше и правила программы по ссылке
            внизу.
          </p>
        ) : (
          <ul
            className={styles.shelfGrid}
            aria-label="Список личных достижений"
          >
            {achievementsList.map((ach, index) => {
              const Icon = resolveAchievementIcon(ach);
              const letter = firstLetter(ach.title);
              const isEarned = !!ach.achieved;
              return (
                <li
                  key={ach.id ?? index}
                  className={`${styles.shelfTile} ${
                    isEarned ? styles.shelfTileEarned : styles.shelfTileLocked
                  }`}
                >
                  <span className={styles.shelfTileStatus}>
                    {isEarned ? "Получено" : "Не получено"}
                  </span>
                  <span className={styles.shelfTileIconWrap}>
                    {Icon ? (
                      <Icon size={26} />
                    ) : (
                      <span className={styles.shelfTileMonogram}>{letter}</span>
                    )}
                  </span>
                  <h4 className={styles.shelfTileTitle}>
                    {ach.title || "Достижение"}
                  </h4>
                  {ach.description && (
                    <p className={styles.shelfTileDesc}>{ach.description}</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* 3. МОСТ К /levels */}
      <div className={styles.levelsBridge}>
        <Link to="/levels" className={styles.levelsBridgeLink}>
          Как начисляются баллы и что даёт каждый уровень
          <ArrowUpRight size={13} />
        </Link>
      </div>
    </div>
  );
};

export default AchievementsTab;
