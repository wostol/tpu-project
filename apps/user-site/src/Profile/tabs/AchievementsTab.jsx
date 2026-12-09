import React, { useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./ProfileTabs.module.css";
import { useProfileData } from "../ProfileDataContext";
import { pluralizePoints } from "./pointsUtils";
import { ArrowUpRight } from "./icons";

import medalClub from "../../image/trophies/medal-club.png";
import medalBronze from "../../image/trophies/medal-bronze.png";
import medalSilver from "../../image/trophies/medal-silver.png";
import medalGold from "../../image/trophies/medal-gold.png";
import medalPlatinum from "../../image/trophies/medal-platinum.png";
import medalSiberian from "../../image/trophies/medal-siberian.png";
import medalLocked from "../../image/trophies/medal-locked.png";

/*
 * Вкладка «Достижения» — «Коллекция трофеев» по фрейму: горизонтальные
 * полки с секциями «Спорт» и «Учёба», карточки-медали на 3D-полке,
 * зелёный бейдж «Новое» на последнем полученном трофее, заблокированные
 * трофеи — серая медаль с замком.
 *
 * Источник трофеев секции «Спорт» — лестница уровней программы: каждая
 * ступень (Бронзовый лев, Серебряный лев, …) — трофей. Получен, если
 * lifetimePoints (заработано за всё время) достигает порога; «Новое» —
 * текущий уровень. Если бэкенд начнёт отдавать /profile/me достижения
 * (массив achievements в контексте), они добавляются на полки: спортивные
 * — в «Спорт», учебные (по ключевым словам) — в «Учёбу».
 */

/* Медали ступеней программы — по порядку уровней. */
const LEVEL_MEDALS = [
  medalClub,
  medalBronze,
  medalSilver,
  medalGold,
  medalPlatinum,
  medalSiberian,
];

const fmt = (n) => Number(n || 0).toLocaleString("ru-RU");

/* Учебные достижения распознаём по ключевым словам в заголовке. */
const isStudyAchievement = (ach) =>
  /учеб|учёб|академ|знани|отлич|гто|зачёт|зачет|сесс|наук/i.test(
    String(ach?.title || ""),
  );

const AchievementsTab = () => {
  const { lifetimePoints, currentLevel, allLevels, achievements } =
    useProfileData();
  const sportRef = useRef(null);

  const levels = useMemo(
    () =>
      [...(Array.isArray(allLevels) ? allLevels : [])]
        .filter((l) => Number.isFinite(Number(l?.minPoints)))
        .sort((a, b) => Number(a.minPoints) - Number(b.minPoints)),
    [allLevels],
  );

  /* Трофеи лестницы уровней — основа полки «Спорт». */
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
          image: LEVEL_MEDALS[index % LEVEL_MEDALS.length],
          earned,
          isNew: earned && currentLevel?.id === level.id,
        };
      }),
    [levels, lifetimePoints, currentLevel],
  );

  /* API-достижения (пока пустой массив — полка уровней самодостаточна). */
  const apiAchievements = Array.isArray(achievements) ? achievements : [];
  const apiTrophies = useMemo(
    () =>
      apiAchievements.map((ach, index) => ({
        id: ach.id ?? `api-${index}`,
        name: ach.title || "Достижение",
        subtitle: ach.achievedAt || ach.description || "Получено",
        image: ach.image || LEVEL_MEDALS[index % LEVEL_MEDALS.length],
        earned: !!ach.achieved,
        isNew: !!ach.achieved && !!ach.isNew,
      })),
    [apiAchievements],
  );

  const sportTrophies = useMemo(
    () => [
      ...apiTrophies.filter((t) => !isStudyAchievement({ title: t.name })),
      ...levelTrophies,
    ],
    [apiTrophies, levelTrophies],
  );
  const studyTrophies = useMemo(
    () => apiTrophies.filter((t) => isStudyAchievement({ title: t.name })),
    [apiTrophies],
  );

  const shelfStats = useMemo(() => {
    const total = sportTrophies.length + studyTrophies.length;
    const earned = [...sportTrophies, ...studyTrophies].filter(
      (t) => t.earned,
    ).length;
    const pct = total === 0 ? 0 : Math.round((earned / total) * 100);
    return { total, earned, pct };
  }, [sportTrophies, studyTrophies]);

  const scrollShelf = (ref) => {
    const node = ref?.current;
    if (!node) return;
    node.scrollBy({ left: 260, behavior: "smooth" });
  };

  return (
    <div className={styles.achievementsTab}>
      {/* Шапка коллекции */}
      <div className={styles.trophyHeader}>
        <div>
          <h2 className={styles.trophyTitle}>Коллекция трофеев</h2>
          <p className={styles.trophySubtitle}>
            Все достижения спортсмена · получено{" "}
            <strong>{shelfStats.earned}</strong> из{" "}
            <strong>{shelfStats.total}</strong>
          </p>
        </div>
        <div
          className={styles.shelfBar}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={shelfStats.pct}
          aria-label={`Получено ${shelfStats.earned} из ${shelfStats.total} трофеев`}
        >
          <div
            className={styles.shelfBarFill}
            style={{ width: `${shelfStats.pct}%` }}
          />
        </div>
      </div>

      {/* ======== Секция «Спорт» ======== */}
      <section
        aria-label="Спортивные достижения"
        className={styles.trophySection}
      >
        <div className={styles.trophySectionHead}>
          <h3 className={styles.trophySectionTitle}>Спорт</h3>
          <span className={styles.trophySectionLine} aria-hidden="true" />
          <button
            type="button"
            className={styles.trophyScrollBtn}
            aria-label="Прокрутить полку спорта вправо"
            onClick={() => scrollShelf(sportRef)}
          >
            ›
          </button>
        </div>

        <div className={styles.trophyShelfWrap}>
          <ul
            ref={sportRef}
            className={styles.trophyShelf}
            aria-label="Спортивные трофеи"
          >
            {sportTrophies.map((trophy) => (
              <li
                key={trophy.id}
                className={`${styles.trophyCard} ${
                  trophy.earned ? "" : styles.trophyCardLocked
                }`}
              >
                {trophy.isNew && (
                  <span className={styles.trophyBadge}>Новое</span>
                )}
                <span className={styles.trophyCardStatus}>
                  {trophy.earned ? "Получено" : "Не получено"}
                </span>
                <span className={styles.trophyMedal}>
                  <img
                    src={trophy.earned ? trophy.image : medalLocked}
                    alt=""
                    aria-hidden="true"
                    loading="lazy"
                  />
                </span>
                <h4 className={styles.trophyName}>{trophy.name}</h4>
                <p className={styles.trophyMeta}>{trophy.subtitle}</p>
              </li>
            ))}
          </ul>
          <div className={styles.trophyShelfBoard} aria-hidden="true" />
        </div>
      </section>

      {/* ======== Секция «Учёба» ======== */}
      <section aria-label="Учебные достижения" className={styles.trophySection}>
        <div className={styles.trophySectionHead}>
          <h3 className={styles.trophySectionTitle}>Учёба</h3>
          <span className={styles.trophySectionLine} aria-hidden="true" />
        </div>

        {studyTrophies.length === 0 ? (
          <div className={styles.trophyShelfWrap}>
            <p className={styles.trophyEmpty}>
              Здесь появятся достижения за учёбу — пока полка ждёт первый
              трофей.
            </p>
            <div
              className={`${styles.trophyShelfBoard} ${styles.trophyShelfBoardEmpty}`}
              aria-hidden="true"
            />
          </div>
        ) : (
          <div className={styles.trophyShelfWrap}>
            <ul className={styles.trophyShelf} aria-label="Учебные трофеи">
              {studyTrophies.map((trophy) => (
                <li
                  key={trophy.id}
                  className={`${styles.trophyCard} ${
                    trophy.earned ? "" : styles.trophyCardLocked
                  }`}
                >
                  {trophy.isNew && (
                    <span className={styles.trophyBadge}>Новое</span>
                  )}
                  <span className={styles.trophyCardStatus}>
                    {trophy.earned ? "Получено" : "Не получено"}
                  </span>
                  <span className={styles.trophyMedal}>
                    <img
                      src={trophy.earned ? trophy.image : medalLocked}
                      alt=""
                      aria-hidden="true"
                      loading="lazy"
                    />
                  </span>
                  <h4 className={styles.trophyName}>{trophy.name}</h4>
                  <p className={styles.trophyMeta}>{trophy.subtitle}</p>
                </li>
              ))}
            </ul>
            <div className={styles.trophyShelfBoard} aria-hidden="true" />
          </div>
        )}
      </section>

      {/* Мост к правилам */}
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
