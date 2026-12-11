import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./AchievementsTab.module.css";
import LevelLadder from "./LevelLadder";
import { useProfileData } from "../ProfileDataContext";
import { apiRequest } from "../../auth/apiClient";
import { pluralizePoints } from "./pointsUtils";
import { LION_STAGES, lionStageForIndex } from "../lionStages";
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  Check,
  Flag,
  GraduationCap,
  Medal,
  Trophy,
} from "./icons";

/*
 * Вкладка «Достижения» — «Путь сибирского льва» + «Коллекция трофеев».
 *
 *   0. МЕТРО-ТРОПА УРОВНЕЙ (LevelLadder) — весь путь по Level.minPoints,
 *      даты из LevelHistory, призы по раскрытию (концепт v2).
 *   1. ШАПКА: «Коллекция трофеев» + «получено X из Y» + мини-бар.
 *   2. СЕТКА ПЕЧАТЕЙ «Спорт» и «Учёба» — ОДИН визуальный словарь с
 *      лестницей: плоские круглые печати без 3D-металла, витрин и
 *      бежевых полок. Уровневые ачивки — герб-бейдж стадии льва
 *      (lionsib.svg: львёнок растёт с уровнем); прочие — иконка ачивки
 *      в круглой печати, незнакомый ключ — заглушка Medal.
 *      Полученные — полноцветные с галочкой и датой (зелёный = успех),
 *      неполученные — контурные с пунктиром и подсказкой условия
 *      (Achievement.description / прогресс).
 *
 * Карусели больше НЕТ: сетка печатей auto-fill — весь справочник
 * виден сразу, стрелок-обманок «тут много, скролль» не осталось.
 *
 * Источник данных — GET /profile/achievements (бэкенд B-031): витрина —
 * весь справочник + факт получения + прогресс. Вкладка грузит его ЛЕНИВО.
 * Если эндпоинт недоступен — фолбэк: печати уровней лестницы.
 */

/* Карта иконок ачивок: ключ = Achievement.icon из БД. */
const ACHIEVEMENT_ICONS = {
  Trophy,
  Medal,
  Flag,
  Calendar,
  GraduationCap,
  BookOpen,
};

const fmt = (n) => Number(n || 0).toLocaleString("ru-RU");

const formatDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d
    .toLocaleDateString("ru-RU", { day: "numeric", month: "short" })
    .replace(/\.$/, "");
};

/* Одна печать коллекции: герб-бейдж/иконка + подпись. */
const TrophyCell = ({ trophy }) => {
  const MedalIcon = trophy.lionSrc
    ? null
    : (ACHIEVEMENT_ICONS[trophy.iconKey] ?? Medal);
  const earned = trophy.earned;
  const progress = !earned ? trophy.progress : null;
  const color = trophy.color || "#003466";

  return (
    <article className={`${styles.cell} ${earned ? "" : styles.cellLocked}`}>
      <div
        className={styles.seal}
        style={{ "--seal-color": color }}
        aria-hidden="true"
      >
        {trophy.lionSrc ? (
          <img
            className={styles.sealLion}
            src={trophy.lionSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
            loading="lazy"
            decoding="async"
          />
        ) : (
          <MedalIcon size={30} className={styles.sealIcon} />
        )}
        {earned && (
          <span className={styles.sealCheck}>
            <Check size={11} />
          </span>
        )}
      </div>
      <h4 className={styles.name}>{trophy.name}</h4>
      <p className={styles.meta}>{trophy.subtitle}</p>
      {earned ? (
        <span className={styles.status}>
          Получено{trophy.awardedDate ? ` · ${trophy.awardedDate}` : ""}
        </span>
      ) : (
        <span className={styles.statusLocked}>
          {progress
            ? `${progress.current}/${progress.target} · ${progress.percent}%`
            : trophy.hint || "Не получено"}
        </span>
      )}
      {!earned && progress && (
        <span
          className={styles.progress}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={progress.target}
          aria-valuenow={progress.current}
          aria-label={`Прогресс: ${progress.current} из ${progress.target}`}
        >
          <span
            className={styles.progressFill}
            style={{ width: `${progress.percent}%` }}
          />
        </span>
      )}
    </article>
  );
};

/* Секция-сетка печатей. */
const TrophyGrid = ({ trophies, emptyText }) => {
  if (trophies.length === 0) {
    return <p className={styles.empty}>{emptyText}</p>;
  }
  return (
    <ul className={styles.grid} role="list">
      {trophies.map((trophy) => (
        <li key={trophy.id} className={styles.gridItem}>
          <TrophyCell trophy={trophy} />
        </li>
      ))}
    </ul>
  );
};

/* Скелетон сетки, пока грузится витрина (GET /profile/achievements). */
const ShelfSkeleton = () => (
  <div className={styles.shelfSkeleton} aria-hidden="true">
    {[0, 1, 2, 3, 4, 5].map((i) => (
      <div key={i} className={styles.shelfSkeletonCell}>
        <span className={`${styles.skeleton} ${styles.shelfSkeletonMedal}`} />
        <span
          className={`${styles.skeleton} ${styles.skeletonLine} ${styles.shelfSkeletonLine}`}
        />
      </div>
    ))}
  </div>
);

const AchievementsTab = () => {
  const { lifetimePoints, currentLevel, allLevels } = useProfileData();

  /* Витрина достижений (GET /profile/achievements, B-031) — лениво. */
  const [showcase, setShowcase] = useState(null);
  const [showcaseLoading, setShowcaseLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiRequest("/profile/achievements");
        if (!cancelled) setShowcase(Array.isArray(data) ? data : []);
      } catch {
        if (!cancelled) setShowcase([]);
      } finally {
        if (!cancelled) setShowcaseLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const achievementsList = useMemo(
    () => (Array.isArray(showcase) ? showcase : []),
    [showcase],
  );
  const hasApiAchievements = achievementsList.length > 0;

  /* Справочник уровней (для стадии льва уровневых ачивок). */
  const levels = useMemo(
    () =>
      [...(Array.isArray(allLevels) ? allLevels : [])]
        .filter((l) => Number.isFinite(Number(l?.minPoints)))
        .sort((a, b) => Number(a.minPoints) - Number(b.minPoints)),
    [allLevels],
  );

  /* Стадия льва для уровневой ачивки: по порогу прогресса, потом по названию. */
  const lionStageForLevelAchievement = (ach) => {
    const byTarget = levels.findIndex(
      (l) => Number(l.minPoints) === Number(ach?.progress?.target),
    );
    const byName = levels.findIndex(
      (l) => l.name && l.name === (ach.title || ""),
    );
    const idx = byTarget >= 0 ? byTarget : byName;
    return idx >= 0
      ? lionStageForIndex(idx, levels.length)
      : LION_STAGES[LION_STAGES.length - 1];
  };

  const apiTrophies = useMemo(
    () =>
      achievementsList.map((ach) => {
        const earned = !!ach.achieved;
        const progress = !earned && ach.progress ? ach.progress : null;
        const isLevel = ach.category === "level";
        const subtitle = earned
          ? ach.description || "Получено"
          : progress && isLevel
            ? `Ещё ${fmt(Math.max(0, progress.target - progress.current))} ${pluralizePoints(Math.max(0, progress.target - progress.current))}`
            : ach.description || "Не получено";
        return {
          id: ach.id ?? ach.code,
          name: ach.title || "Достижение",
          subtitle,
          category: ach.category,
          iconKey: isLevel ? null : ach.icon,
          lionSrc:
            isLevel && levels.length > 0
              ? lionStageForLevelAchievement(ach)
              : null,
          color: ach.color,
          earned,
          progress,
          hint: !earned && !progress ? ach.description || "" : "",
          awardedDate: earned ? formatDate(ach.awardedAt) : "",
        };
      }),
    [achievementsList, levels],
  );

  /* Фолбэк (старый API без achievements): печати уровней лестницы. */
  const levelTrophies = useMemo(
    () =>
      levels.map((level, index) => {
        const min = Number(level.minPoints) || 0;
        const earned = lifetimePoints >= min;
        const delta = Math.max(0, min - lifetimePoints);
        return {
          id: `level-${level.id ?? index}`,
          name: level.name || `Уровень ${index + 1}`,
          subtitle: earned
            ? `Порог ${fmt(min)} ${pluralizePoints(min)}`
            : `Ещё ${fmt(delta)} ${pluralizePoints(delta)}`,
          category: "level",
          iconKey: null,
          lionSrc: lionStageForIndex(index, levels.length),
          color: level.color,
          earned,
          progress: null,
          hint: "",
          awardedDate: "",
        };
      }),
    [levels, lifetimePoints],
  );

  const sportTrophies = useMemo(
    () =>
      hasApiAchievements
        ? apiTrophies.filter((t) => t.category !== "study")
        : levelTrophies,
    [hasApiAchievements, apiTrophies, levelTrophies],
  );
  const studyTrophies = useMemo(
    () =>
      hasApiAchievements
        ? apiTrophies.filter((t) => t.category === "study")
        : [],
    [hasApiAchievements, apiTrophies],
  );

  const shelfStats = useMemo(() => {
    const total = sportTrophies.length + studyTrophies.length;
    const earned = [...sportTrophies, ...studyTrophies].filter(
      (t) => t.earned,
    ).length;
    const pct = total === 0 ? 0 : Math.round((earned / total) * 100);
    return { total, earned, pct };
  }, [sportTrophies, studyTrophies]);

  return (
    <div className={styles.achievementsTab}>
      {/* 0. МЕТРО-ТРОПА УРОВНЕЙ — «где я на всём пути» */}
      <LevelLadder />

      {/* Шапка коллекции */}
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}>Коллекция трофеев</h2>
          <p className={styles.subtitle}>
            {showcaseLoading ? (
              "Загружаем коллекцию…"
            ) : (
              <>
                Все достижения спортсмена · получено{" "}
                <strong>{shelfStats.earned}</strong> из{" "}
                <strong>{shelfStats.total}</strong>
              </>
            )}
          </p>
        </div>
        <div
          className={styles.bar}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={shelfStats.pct}
          aria-label={`Получено ${shelfStats.earned} из ${shelfStats.total} трофеев`}
        >
          <div
            className={styles.barFill}
            style={{ width: `${shelfStats.pct}%` }}
          />
        </div>
      </div>

      {/* ======== Печати «Спорт» ======== */}
      <section aria-label="Спортивные достижения" className={styles.section}>
        <div className={styles.sectionHead}>
          <h3 className={styles.sectionTitle}>Спорт</h3>
          <span className={styles.sectionLine} aria-hidden="true" />
        </div>
        {showcaseLoading ? (
          <ShelfSkeleton />
        ) : (
          <TrophyGrid
            trophies={sportTrophies}
            emptyText="Здесь появятся печати за спорт и активность клуба."
          />
        )}
      </section>

      {/* ======== Печати «Учёба» ======== */}
      <section aria-label="Учебные достижения" className={styles.section}>
        <div className={styles.sectionHead}>
          <h3 className={styles.sectionTitle}>Учёба</h3>
          <span className={styles.sectionLine} aria-hidden="true" />
        </div>
        {showcaseLoading ? (
          <ShelfSkeleton />
        ) : (
          <TrophyGrid
            trophies={studyTrophies}
            emptyText="Ачивки за учёбу — за учебно-научные мероприятия: олимпиады, конференции, конкурсы. Посетите первый — и печать займёт место в коллекции."
          />
        )}
      </section>

      {/* Мост к правилам */}
      <div className={styles.bridge}>
        <Link to="/levels" className={styles.bridgeLink}>
          Как начисляются баллы и что даёт каждый уровень
          <ArrowUpRight size={13} />
        </Link>
      </div>
    </div>
  );
};

export default AchievementsTab;
