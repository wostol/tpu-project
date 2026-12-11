import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./AchievementsTab.module.css";
import LevelLadder from "./LevelLadder";
import { useProfileData } from "../ProfileDataContext";
import { apiRequest } from "../../auth/apiClient";
import { finishForIndex } from "../lionFinishes";
import LionSeal from "../LionSeal";
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  Check,
  Flag,
  GraduationCap,
  Lock,
  Medal,
  Trophy,
} from "./icons";

/*
 * Вкладка «Достижения» — «Путь сибирского льва» + «Коллекция трофеев».
 *
 *   0. МЕТРО-ТРОПА УРОВНЕЙ (LevelLadder) — весь путь по Level.minPoints,
 *      даты из LevelHistory, призы по раскрытию (концепт v2).
 *   1. ШАПКА: «Коллекция трофеев» + «получено X из Y» — числом, БЕЗ
 *      мини-бара: прогресс уровня живёт в кольце профиля и на тропе,
 *      третьего дублирования здесь нет.
 *   2. СЕТКА МЕДАЛЬОНОВ «Спорт» — ОДИН визуальный словарь с тропой:
 *      уровневые ачивки — медальон льва В ОТДЕЛКЕ ступени (гравировка →
 *      металлы → сталь+корона); прочие — иконка ачивки в круглой печати,
 *      незнакомый ключ — заглушка Medal.
 *
 * ПРАВИЛА КОЛЛЕКЦИИ (ревизия v5 — «один лев, шесть отделок»):
 *   • БЕЗ АЧИВОК ЗА УЧЁБУ: достижения учебно-научных мероприятий не
 *     сидируются и на полке не показываются (B-007/B-031) — фильтр
 *     category !== "study" страховкой на случай старых данных;
 *   • БЕЗ ПОЛОСОК И ПРОЦЕНТОВ: полученные — полноцветные с галочкой
 *     (navy) и датой, неполученные — GHOST-МЕДАЛЬОН (тот же лев
 *     в muted-стали, ~45 %) + замок-бейдж и условие обычным текстом
 *     (Achievement.description). Никаких «0/1 · 0%», колец и баров —
 *     «сколько осталось» уже сказано в кольце и на тропе;
 *   • ЗЕЛЁНЫЙ — ТОЛЬКО ВАЛЮТА (баллы в магазине): статусы и галочки
 *     коллекции — navy/ink, у успеха нет цвета уровня.
 *
 * Карусели нет: сетка печатей auto-fill — весь справочник виден сразу.
 *
 * Источник данных — GET /profile/achievements (бэкенд B-031): витрина —
 * весь справочник + факт получения. Вкладка грузит его ЛЕНИВО.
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

const formatDate = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d
    .toLocaleDateString("ru-RU", { day: "numeric", month: "short" })
    .replace(/\.$/, "");
};

/*
 * Одна печать коллекции: медальон-бейдж/иконка + подпись + статус.
 * Неполученная уровневая ачивка — GHOST: тот же лев той же ступени
 * в muted-стали (~45 %), «вот что заберёшь», + замок-бейдж поверх.
 */
const TrophyCell = ({ trophy }) => {
  const MedalIcon = trophy.lionFinish
    ? null
    : (ACHIEVEMENT_ICONS[trophy.iconKey] ?? Medal);
  const earned = trophy.earned;
  const color = trophy.color || "#003466";

  return (
    <article className={`${styles.cell} ${earned ? "" : styles.cellLocked}`}>
      <div
        className={styles.seal}
        style={{ "--seal-color": color }}
        aria-hidden="true"
      >
        {trophy.lionFinish ? (
          <LionSeal
            className={styles.sealLion}
            finish={trophy.lionFinish}
            color={color}
            size={84}
            ghost={!earned}
          />
        ) : (
          <MedalIcon size={30} className={styles.sealIcon} />
        )}
        {earned && (
          <span className={styles.sealCheck}>
            <Check size={11} />
          </span>
        )}
        {!earned && trophy.lionFinish && (
          <span className={styles.sealLock}>
            <Lock size={11} />
          </span>
        )}
      </div>
      <h4 className={styles.name}>{trophy.name}</h4>
      <p className={styles.meta}>{trophy.subtitle}</p>
      {earned && (
        <span className={styles.status}>
          Получено{trophy.awardedDate ? ` · ${trophy.awardedDate}` : ""}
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

  /* Справочник уровней (возраст льва уровневых ачивок). */
  const levels = useMemo(
    () =>
      [...(Array.isArray(allLevels) ? allLevels : [])]
        .filter((l) => Number.isFinite(Number(l?.minPoints)))
        .sort((a, b) => Number(a.minPoints) - Number(b.minPoints)),
    [allLevels],
  );

  /* Отделка льва уровневой ачивки: по порогу прогресса, потом по названию. */
  const finishForLevelAchievement = (ach) => {
    const byTarget = levels.findIndex(
      (l) => Number(l.minPoints) === Number(ach?.progress?.target),
    );
    const byName = levels.findIndex(
      (l) => l.name && l.name === (ach.title || ""),
    );
    const idx = byTarget >= 0 ? byTarget : byName;
    return idx >= 0 ? finishForIndex(idx, levels.length) : "siberian";
  };

  /*
   * Витрина → трофеи. Учёба (category === "study") НЕ показывается:
   * ачивок за учёбу в справочнике нет (B-007), страховочный фильтр —
   * на случай старых записей в БД. Подзаголовок у неполученной —
   * условие обычным текстом (description), БЕЗ «осталось N» и
   * «current/target · %»: полосок и процентов на полке нет.
   */
  const apiTrophies = useMemo(
    () =>
      achievementsList
        .filter((ach) => ach.category !== "study")
        .map((ach) => {
          const earned = !!ach.achieved;
          const isLevel = ach.category === "level";
          const subtitle = ach.description || "Получено";
          return {
            id: ach.id ?? ach.code,
            name: ach.title || "Достижение",
            subtitle,
            category: ach.category,
            iconKey: isLevel ? null : ach.icon,
            lionFinish:
              isLevel && levels.length > 0
                ? finishForLevelAchievement(ach)
                : null,
            color: ach.color,
            earned,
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
        return {
          id: `level-${level.id ?? index}`,
          name: level.name || `Уровень ${index + 1}`,
          subtitle: `Порог ${min.toLocaleString("ru-RU")} баллов`,
          category: "level",
          iconKey: null,
          lionFinish: finishForIndex(index, levels.length),
          color: level.color,
          earned,
          awardedDate: "",
        };
      }),
    [levels, lifetimePoints],
  );

  const sportTrophies = useMemo(
    () => (hasApiAchievements ? apiTrophies : levelTrophies),
    [hasApiAchievements, apiTrophies, levelTrophies],
  );

  const shelfStats = useMemo(() => {
    const total = sportTrophies.length;
    const earned = sportTrophies.filter((t) => t.earned).length;
    return { total, earned };
  }, [sportTrophies]);

  return (
    <div className={styles.achievementsTab}>
      {/* 0. МЕТРО-ТРОПА УРОВНЕЙ — «где я на всём пути» */}
      <LevelLadder />

      {/* Шапка коллекции: счёт числом, без мини-бара */}
      <div className={styles.header}>
        <div>
          <h2 className={styles.title}>Коллекция трофеев</h2>
          <p className={styles.subtitle}>
            {showcaseLoading ? (
              "Загружаем коллекцию…"
            ) : (
              <>
                Спортивные достижения клуба · получено{" "}
                <strong>{shelfStats.earned}</strong> из{" "}
                <strong>{shelfStats.total}</strong>
              </>
            )}
          </p>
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
