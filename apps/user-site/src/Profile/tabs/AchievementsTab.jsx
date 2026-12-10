import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./ProfileTabs.module.css";
import { useProfileData } from "../ProfileDataContext";
import { apiRequest } from "../../auth/apiClient";
import { pluralizePoints } from "./pointsUtils";
import {
  ArrowUpRight,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Flag,
  GraduationCap,
  Medal,
  Trophy,
} from "./icons";

import medalClub from "../../image/trophies/medal-club.png";
import medalBronze from "../../image/trophies/medal-bronze.png";
import medalSilver from "../../image/trophies/medal-silver.png";
import medalGold from "../../image/trophies/medal-gold.png";
import medalPlatinum from "../../image/trophies/medal-platinum.png";
import medalSiberian from "../../image/trophies/medal-siberian.png";
import medalLocked from "../../image/trophies/medal-locked.png";

/*
 * Вкладка «Достижения» — «Коллекция трофеев» (B-031).
 *
 *   1. ШАПКА: «Коллекция трофеев» + «получено X из Y» + мини-бар.
 *   2. ПОЛКА «СПОРТ» — СЛАЙДЕР по кнопкам СБОКУ (не скролл): страницы
 *      по 4/3/2 трофея (десктоп/планшет/мобайл), стрелки ‹ › с
 *     disabled-состояниями на краях, точки-пагинация под полкой.
 *   3. ПОЛКА «УЧЁБА» — такой же слайдер для учебно-научных ачивек.
 *
 * Трофей — НЕ карточка: объёмная оправа-медальон (блик + внутренние
 * тени + металл. обод + свечение цветом ачивки) стоит прямо на 3D-полке
 * (доска-планка с тенью), имя и статус — подпись под трофеем. У неполу-
 * ченных — приглушённая гравировка, пунктирный обод и прогресс-бар
 * («3/20 · 15%»). Зелёный бейдж «Новое» — ачивка получена за 7 дней.
 *
 * Источник данных — GET /profile/achievements (бэкенд B-031): витрина —
 * весь справочник + факт получения + прогресс. Вкладка грузит его ЛЕНИВО,
 * потому что статичный справочник больше не таскается в GET /profile/me
 * (там остался только компактный список полученных [{code, awardedAt}]).
 * Категория 'study' → полка «Учёба», остальные ('level' — медали
 * уровней, 'activity' — иконки) → «Спорт». Если эндпоинт недоступен
 * (старый API / сбой сети) — фолбэк: трофеи лестницы уровней, как раньше.
 */

/* Медали уровней программы — по коду ачивки. */
const LEVEL_MEDALS = [
  medalClub,
  medalBronze,
  medalSilver,
  medalGold,
  medalPlatinum,
  medalSiberian,
];
const LEVEL_MEDAL_BY_CODE = {
  level_registration: medalClub,
  level_bronze: medalBronze,
  level_silver: medalSilver,
  level_gold: medalGold,
  level_platinum: medalPlatinum,
  level_siberian: medalSiberian,
};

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
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
};

const isNewlyAwarded = (iso) => {
  if (!iso) return false;
  const d = new Date(iso).getTime();
  if (Number.isNaN(d)) return false;
  return Date.now() - d < 7 * 24 * 60 * 60 * 1000;
};

/* ── Слайдер-полка: страницы по perPage, кнопки сбоку, точки ─────────── */
const usePerPage = () => {
  const [perPage, setPerPage] = useState(4);
  useEffect(() => {
    const mqMobile = window.matchMedia("(max-width: 640px)");
    const mqTablet = window.matchMedia("(max-width: 1024px)");
    const update = () =>
      setPerPage(mqMobile.matches ? 2 : mqTablet.matches ? 3 : 4);
    update();
    mqMobile.addEventListener("change", update);
    mqTablet.addEventListener("change", update);
    return () => {
      mqMobile.removeEventListener("change", update);
      mqTablet.removeEventListener("change", update);
    };
  }, []);
  return perPage;
};

const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

/* Один трофей на полке: медальон в оправе + подпись. Никакой «карточки». */
const TrophyCell = ({ trophy }) => {
  const MedalIcon = trophy.iconKey ? ACHIEVEMENT_ICONS[trophy.iconKey] : null;
  const earned = trophy.earned;
  const progress = !earned ? trophy.progress : null;

  return (
    <div
      className={`${styles.trophyCell} ${earned ? "" : styles.trophyCellLocked}`}
    >
      <div
        className={styles.trophyFigure}
        style={{ "--trophy-color": trophy.color || "#003465" }}
      >
        <span className={styles.trophyHalo} aria-hidden="true" />
        <span className={styles.trophyMedal} aria-hidden="true">
          {trophy.image ? (
            <img
              src={earned ? trophy.image : medalLocked}
              alt=""
              loading="lazy"
              className={styles.trophyMedalImg}
            />
          ) : MedalIcon ? (
            <MedalIcon size={46} className={styles.trophyMedalIcon} />
          ) : (
            <span className={styles.trophyMonogram}>
              {String(trophy.name || "?")
                .charAt(0)
                .toUpperCase()}
            </span>
          )}
        </span>
        {trophy.isNew && <span className={styles.trophyBadge}>Новое</span>}
      </div>
      {/* Доска-полка под медальоном — сегменты смыкаются в сплошную полку */}
      <div className={styles.trophyCellBoard} aria-hidden="true" />
      <h4 className={styles.trophyName}>{trophy.name}</h4>
      <p className={styles.trophyMeta}>{trophy.subtitle}</p>
      {earned ? (
        <span className={styles.trophyStatus}>
          Получено{trophy.awardedDate ? ` · ${trophy.awardedDate}` : ""}
        </span>
      ) : (
        <span className={styles.trophyStatusLocked}>
          {progress
            ? `${progress.current}/${progress.target} · ${progress.percent}%`
            : "Не получено"}
        </span>
      )}
      {!earned && progress && (
        <span
          className={styles.trophyProgress}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={progress.target}
          aria-valuenow={progress.current}
          aria-label={`Прогресс: ${progress.current} из ${progress.target}`}
        >
          <span
            className={styles.trophyProgressFill}
            style={{ width: `${progress.percent}%` }}
          />
        </span>
      )}
    </div>
  );
};

/* Секция-полка со слайдером. */
const TrophyShelfSlider = ({ trophies, label, emptyText }) => {
  const perPage = usePerPage();
  const [requestedPage, setRequestedPage] = useState(0);
  const pages = useMemo(() => chunk(trophies, perPage), [trophies, perPage]);
  const maxPage = Math.max(0, pages.length - 1);
  // Активная страница — производное значение: если perPage вырос и страниц
  // стало меньше, показываем последнюю (setState в effect не нужен).
  const page = Math.min(requestedPage, maxPage);

  if (trophies.length === 0) {
    return (
      <div className={styles.trophyShelfWrap}>
        <p className={styles.trophyEmpty}>{emptyText}</p>
        <div
          className={`${styles.trophyShelfBoard} ${styles.trophyShelfBoardEmpty}`}
          aria-hidden="true"
        />
      </div>
    );
  }

  const canPrev = page > 0;
  const canNext = page < maxPage;

  return (
    <div className={styles.sliderRoot}>
      <div className={styles.sliderRow}>
        <button
          type="button"
          className={`${styles.sliderBtn} ${canPrev ? "" : styles.sliderBtnDisabled}`}
          onClick={() => setRequestedPage(Math.max(0, page - 1))}
          disabled={!canPrev}
          aria-label="Предыдущие трофеи"
          aria-controls={`shelf-${label}`}
        >
          <ChevronLeft size={22} />
        </button>

        <div
          id={`shelf-${label}`}
          className={styles.sliderViewport}
          role="group"
          aria-roledescription="Карусель"
          aria-label={label}
        >
          <ul
            className={styles.sliderTrack}
            style={{ transform: `translate3d(-${page * 100}%, 0, 0)` }}
          >
            {pages.map((items, i) => (
              <li
                key={`page-${i}`}
                className={styles.sliderPage}
                aria-hidden={i === page ? undefined : "true"}
              >
                {items.map((trophy) => (
                  <TrophyCell key={trophy.id} trophy={trophy} />
                ))}
              </li>
            ))}
          </ul>
        </div>

        <button
          type="button"
          className={`${styles.sliderBtn} ${canNext ? "" : styles.sliderBtnDisabled}`}
          onClick={() => setRequestedPage(Math.min(maxPage, page + 1))}
          disabled={!canNext}
          aria-label="Следующие трофеи"
          aria-controls={`shelf-${label}`}
        >
          <ChevronRight size={22} />
        </button>
      </div>

      {pages.length > 1 && (
        <div
          className={styles.sliderDots}
          role="tablist"
          aria-label="Страницы полки"
        >
          {pages.map((_, i) => (
            <button
              key={`dot-${i}`}
              type="button"
              className={`${styles.sliderDot} ${i === page ? styles.sliderDotActive : ""}`}
              onClick={() => setRequestedPage(i)}
              aria-label={`Страница ${i + 1}`}
              aria-current={i === page ? "page" : undefined}
            />
          ))}
        </div>
      )}
    </div>
  );
};

/* Скелетон полки, пока грузится витрина (GET /profile/achievements). */
const ShelfSkeleton = () => (
  <div className={styles.shelfSkeleton} aria-hidden="true">
    {[0, 1, 2, 3].map((i) => (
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

  /* Витрина достижений (GET /profile/achievements, B-031) — лениво:
   * грузится только при открытой вкладке. /profile/me синхронизацию
   * не запускает и справочник не содержит — только факты получения. */
  const [showcase, setShowcase] = useState(null);
  const [showcaseLoading, setShowcaseLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await apiRequest("/profile/achievements");
        if (!cancelled) setShowcase(Array.isArray(data) ? data : []);
      } catch {
        // Старый бэкенд без эндпоинта или сбой сети — ниже сработает
        // фолбэк на трофеи лестницы уровней.
        if (!cancelled) setShowcase([]);
      } finally {
        if (!cancelled) setShowcaseLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /* API-витрина достижений (GET /profile/achievements, B-031). */
  const achievementsList = useMemo(
    () => (Array.isArray(showcase) ? showcase : []),
    [showcase],
  );
  const hasApiAchievements = achievementsList.length > 0;

  const apiTrophies = useMemo(
    () =>
      achievementsList.map((ach) => {
        const earned = !!ach.achieved;
        const progress = !earned && ach.progress ? ach.progress : null;
        const subtitle = earned
          ? ach.description || "Получено"
          : progress && ach.category === "level"
            ? `Ещё ${fmt(Math.max(0, progress.target - progress.current))} ${pluralizePoints(Math.max(0, progress.target - progress.current))}`
            : ach.description || "Не получено";
        return {
          id: ach.id ?? ach.code,
          name: ach.title || "Достижение",
          subtitle,
          category: ach.category,
          image: LEVEL_MEDAL_BY_CODE[ach.code] || null,
          iconKey: LEVEL_MEDAL_BY_CODE[ach.code] ? null : ach.icon,
          color: ach.color,
          earned,
          isNew: earned && isNewlyAwarded(ach.awardedAt),
          progress,
          awardedDate: earned ? formatDate(ach.awardedAt) : "",
        };
      }),
    [achievementsList],
  );

  /* Фолбэк (старый API без achievements): трофеи лестницы уровней. */
  const levels = useMemo(
    () =>
      [...(Array.isArray(allLevels) ? allLevels : [])]
        .filter((l) => Number.isFinite(Number(l?.minPoints)))
        .sort((a, b) => Number(a.minPoints) - Number(b.minPoints)),
    [allLevels],
  );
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
          iconKey: null,
          color: level.color,
          earned,
          isNew: earned && currentLevel?.id === level.id,
          progress: null,
          awardedDate: "",
        };
      }),
    [levels, lifetimePoints, currentLevel],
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
      {/* Шапка коллекции */}
      <div className={styles.trophyHeader}>
        <div>
          <h2 className={styles.trophyTitle}>Коллекция трофеев</h2>
          <p className={styles.trophySubtitle}>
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

      {/* ======== Полка «Спорт» — слайдер по кнопкам ======== */}
      <section
        aria-label="Спортивные достижения"
        className={styles.trophySection}
      >
        <div className={styles.trophySectionHead}>
          <h3 className={styles.trophySectionTitle}>Спорт</h3>
          <span className={styles.trophySectionLine} aria-hidden="true" />
        </div>
        {showcaseLoading ? (
          <ShelfSkeleton />
        ) : (
          <TrophyShelfSlider
            trophies={sportTrophies}
            label="Спортивные трофеи"
            emptyText="Здесь появятся трофеи за спорт и активность клуба."
          />
        )}
      </section>

      {/* ======== Полка «Учёба» — слайдер по кнопкам ======== */}
      <section aria-label="Учебные достижения" className={styles.trophySection}>
        <div className={styles.trophySectionHead}>
          <h3 className={styles.trophySectionTitle}>Учёба</h3>
          <span className={styles.trophySectionLine} aria-hidden="true" />
        </div>
        {showcaseLoading ? (
          <ShelfSkeleton />
        ) : (
          <TrophyShelfSlider
            trophies={studyTrophies}
            label="Учебные трофеи"
            emptyText="Ачивки за учёбу — за учебно-научные мероприятия: олимпиады, конференции, конкурсы. Посетите первый — и трофей займёт место на полке."
          />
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
