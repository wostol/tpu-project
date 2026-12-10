import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import useAuth from "../auth/useAuth";
import { apiRequest } from "../auth/apiClient";
import { ProfileSkeleton } from "../component/Skeleton";
import {
  OverviewTab,
  AchievementsTab,
  PointsTab,
  OrdersTab,
  SettingsTab,
} from "./tabs";
import { LEVELS_FALLBACK, normalizeLevels } from "../pages/levelsData";
import { useProfile } from "./useProfile";
import { ProfileDataProvider } from "./ProfileDataContext";
import { getLevelTier, pluralizePoints, formatBonus } from "./tabs/pointsUtils";
import { error as logError } from "../lib/logger";
import {
  Users,
  Medal,
  Star,
  ShoppingBag,
  Settings as SettingsIcon,
} from "./tabs/icons";
import styles from "./tabs/ProfileTabs.module.css";

/*
 * Личный кабинет «Сибирских Львов» — цифровая клубная карта спортсмена.
 *
 * Концепция: один физический объект-якорь (клубная карта уровня) +
 * бумажный кабинет с лентами операций, билетами на мероприятия и полкой
 * трофеев. Не сетка одинаковых карточек, не лендинг, не motivational poster.
 *
 * Структура вкладок осталась прежней (?tab=...), но оболочка пересобрана:
 *   - шапка без «Выйти» (кнопка уехала в Настройки, где ей место);
 *   - одна клубная карта (уровень + баланс по смыслам + бонус к физ-ре
 *     отдельной маркой с перфорацией, висящей на краю карты);
 *   - сегментированный прогресс-бар с насечками порогов уровней;
 *   - таб-бар с ink-bar, счётчиками и клавиатурной навигацией.
 *
 * Данные: useProfile (GET /profile/me) + authStore + заказы + уровни.
 * Контракт: баланс = User.totalPoints; уровень = по lifetimePoints
 * (totalPoints ≠ lifetimePoints: первая тратится в магазине, вторая —
 * накопленный итог, определяющий ступень).
 */

const TABS = [
  { key: "overview", label: "Обзор", Icon: Users },
  { key: "achievements", label: "Достижения", Icon: Medal },
  { key: "points", label: "Баллы", Icon: Star },
  { key: "orders", label: "Заказы", Icon: ShoppingBag },
  { key: "settings", label: "Настройки", Icon: SettingsIcon },
];

// Маппинг старых значений ?tab= на новые вкладки
const LEGACY_TAB_MAP = {
  statictick: "points",
  notifications: "settings",
  mypoints: "points",
};

const normalizeTab = (raw) => {
  const t = (raw || "overview").toLowerCase();
  if (TABS.some((x) => x.key === t)) return t;
  return LEGACY_TAB_MAP[t] || "overview";
};

/*
 * Водяной лев — силуэт в углу клубной карты. Геометрический: 8 эллипсов
 * гривы + голова + уши + морда. Цвет currentColor, opacity регулируется
 * на обёртке. Не иконка — отдельный inline SVG только для карты.
 */
const LionWatermark = ({ className }) => (
  <svg
    className={className}
    viewBox="0 0 240 240"
    aria-hidden="true"
    focusable="false"
  >
    <g fill="currentColor">
      {Array.from({ length: 8 }).map((_, i) => {
        const angle = (i * 45 * Math.PI) / 180;
        const cx = 120 + Math.cos(angle) * 72;
        const cy = 120 + Math.sin(angle) * 72;
        return (
          <ellipse
            key={i}
            cx={cx}
            cy={cy}
            rx="20"
            ry="44"
            transform={`rotate(${i * 45} ${cx} ${cy})`}
          />
        );
      })}
      <circle cx="120" cy="120" r="52" />
      <circle cx="92" cy="90" r="14" />
      <circle cx="148" cy="90" r="14" />
      <ellipse cx="120" cy="150" rx="22" ry="16" />
    </g>
  </svg>
);

function ProfilePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = normalizeTab(searchParams.get("tab"));
  const tabListRef = useRef(null);

  const switchTab = (key) => {
    setSearchParams(key === "overview" ? {} : { tab: key }, { replace: true });
  };

  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [allLevels, setAllLevels] = useState([]);
  const [levelsLoading, setLevelsLoading] = useState(true);
  const { user, loading, logout } = useAuth();

  const {
    profile,
    loading: profileLoading,
    refresh: refreshProfile,
  } = useProfile();
  const navigate = useNavigate();

  // Свежие плоские поля профиля поверх auth-пользователя. null/undefined
  // фильтруются, чтобы пустые ТПУ-поля не затирали значения из authStore.
  const mergedUser = useMemo(() => {
    if (!profile) return user;
    const fresh = Object.fromEntries(
      Object.entries(profile).filter(
        ([, value]) => value !== null && value !== undefined,
      ),
    );
    return { ...user, ...fresh };
  }, [user, profile]);

  // Баланс (тратится) — User.totalPoints (в БД поля user.points нет).
  const totalPoints = Number(mergedUser?.totalPoints) || 0;
  // Накопленный итог (определяет уровень) — НЕ тратится. Бэкенд отдаёт
  // lifetimePoints в /profile/me; если поля нет — падаем на totalPoints,
  // чтобы вкладки не падали.
  // Багфикс фазы 4: раньше `Number(...) ?? totalPoints` — Number() не
  // возвращает null/undefined, поэтому NaN так и оставался NaN и ломал
  // прогресс-бар. Теперь явная проверка Number.isFinite.
  const lifetimeRaw = Number(mergedUser?.lifetimePoints);
  const lifetimePoints = Number.isFinite(lifetimeRaw)
    ? lifetimeRaw
    : totalPoints;

  // LR7 [I.06.01]: «Бонус по физкультуре (накоплено за семестр)».
  // Бэкенд /profile/me отдаёт physEdBonus (накоплено за всё время) и
  // physEdBonusSemester (за текущий учебный семестр, расчёт по записям
  // PointsHistory entryType='phys_ed_bonus' — shared/semester.ts).
  const physEdBonus = Number(mergedUser?.physEdBonus) || 0;
  const physEdSemesterRaw = Number(mergedUser?.physEdBonusSemester);
  const physEdBonusSemester = Number.isFinite(physEdSemesterRaw)
    ? physEdSemesterRaw
    : 0;
  const semesterLabel = mergedUser?.semesterLabel || null;

  useEffect(() => {
    const fetchOrders = async () => {
      try {
        const data = await apiRequest("/profile/orders");
        setOrders(Array.isArray(data) ? data : (data?.data ?? []));
      } catch (error) {
        logError("Ошибка загрузки заказов:", error);
        setOrders([]);
      } finally {
        setOrdersLoading(false);
      }
    };
    fetchOrders();
  }, []);

  useEffect(() => {
    const fetchLevels = async () => {
      try {
        const data = await apiRequest("/levels");
        const normalized = normalizeLevels(data);
        setAllLevels(
          normalized.length > 0 ? normalized : normalizeLevels(LEVELS_FALLBACK),
        );
      } catch (error) {
        logError(
          "Ошибка загрузки уровней (использую локальный фолбэк):",
          error,
        );
        setAllLevels(normalizeLevels(LEVELS_FALLBACK));
      } finally {
        setLevelsLoading(false);
      }
    };
    fetchLevels();
  }, []);

  const handleLogout = async () => {
    try {
      await logout();
      navigate("/", { replace: true });
    } catch (error) {
      logError("Ошибка при выходе:", error);
      navigate("/", { replace: true });
    }
  };

  // ФИО одной строкой
  const userFullName = useMemo(() => {
    const parts = [
      mergedUser?.lastName,
      mergedUser?.firstName,
      mergedUser?.middleName,
    ].filter(Boolean);
    if (parts.length > 0) return parts.join(" ");
    return mergedUser?.name || mergedUser?.email || "Пользователь";
  }, [mergedUser]);

  // Группа / институт — плоские поля User (group / faculty), с фолбэком
  // на вложенные ТПУ-данные из authStore, если плоских полей ещё нет.
  const userGroup =
    mergedUser?.group ||
    user?.userInfo?.studyInfo?.data?.studies?.[0]?.gruppa ||
    "—";
  const userFaculty =
    mergedUser?.faculty ||
    user?.userInfo?.studyInfo?.data?.studies?.[0]?.department ||
    "—";
  const userFacultyShort = userFaculty.includes(
    "Инженерная школа информационных технологий",
  )
    ? "ИШИТР"
    : userFaculty;

  // Уровни по возрастанию порога — единый порядок для лестницы и прогресса.
  const sortedLevels = useMemo(
    () =>
      [...allLevels]
        .filter((l) => Number.isFinite(Number(l?.minPoints)))
        .sort((a, b) => Number(a.minPoints) - Number(b.minPoints)),
    [allLevels],
  );

  // Текущий уровень считается по lifetimePoints (накопленному итогу), НЕ
  // по totalPoints — баланс тратится в магазине, а ступень не должна
  // падать после покупки.
  const currentLevel = useMemo(() => {
    const desc = [...sortedLevels].sort(
      (a, b) => Number(b.minPoints) - Number(a.minPoints),
    );
    return (
      desc.find((l) => lifetimePoints >= Number(l.minPoints)) ||
      sortedLevels[0] ||
      null
    );
  }, [sortedLevels, lifetimePoints]);

  const nextLevel = useMemo(
    () =>
      sortedLevels.find((l) => Number(l.minPoints) > lifetimePoints) || null,
    [sortedLevels, lifetimePoints],
  );

  // Достижения — из GET /profile/me (B-031): компактный список ПОЛУЧЕННЫХ
  // ачивок [{code, awardedAt}] — только личные факты, без справочника.
  // Вся витрина (справочник + прогресс) — GET /profile/achievements,
  // его вкладка «Достижения» грузит лениво (см. AchievementsTab).
  const achievementsData = useMemo(
    () =>
      Array.isArray(mergedUser?.achievements) ? mergedUser.achievements : [],
    [mergedUser],
  );

  // Счётчики на табах (без лишних запросов — из уже загруженных данных).
  // Счётчик «Достижения» = сколько ачивок получено (длина компактного
  // списка из /profile/me). Совместимость со старым контрактом: если
  // элементы ещё несут флаг achieved — считаем по флагу. Если списка
  // нет — фолбэк: ступени лестницы уровней, порог которых закрыт
  // lifetimePoints.
  const counters = useMemo(() => {
    const list = achievementsData || [];
    const earned = list.filter(
      (a) => a.achieved === undefined || a.achieved,
    ).length;
    const levelEarned = sortedLevels.filter(
      (l) => lifetimePoints >= Number(l.minPoints),
    ).length;
    return {
      achievements: {
        earned: list.length > 0 ? earned : levelEarned,
        total: list.length,
      },
      orders: (orders || []).length,
    };
  }, [achievementsData, orders, sortedLevels, lifetimePoints]);

  // Прогресс: 0..100 по диапазону уровней. Насечки на порогах, призрак на
  // следующем уровне. Заполняется один раз при монтировании (CSS-анимация).
  const progress = useMemo(() => {
    if (sortedLevels.length === 0) {
      return {
        pct: 0,
        notches: [],
        ghostPct: null,
        startName: "",
        endName: "",
        isMax: false,
        pointsToNext: 0,
        range: "",
      };
    }
    const min0 = Number(sortedLevels[0].minPoints) || 0;
    const last = sortedLevels[sortedLevels.length - 1];
    const maxAll = Number(last.minPoints) || min0;
    const range = Math.max(1, maxAll - min0);
    const clamped = Math.min(maxAll, Math.max(min0, lifetimePoints));
    const pct = Math.min(100, Math.max(0, ((clamped - min0) / range) * 100));

    const notches = sortedLevels
      .slice(1)
      .map((l) => {
        const v = Number(l.minPoints) || 0;
        return { pct: ((v - min0) / range) * 100, level: l };
      })
      .filter((n) => Number.isFinite(n.pct) && n.pct > 0 && n.pct < 100);

    const ghostPct = nextLevel
      ? ((Number(nextLevel.minPoints) - min0) / range) * 100
      : null;

    const isMax = !nextLevel;
    const pointsToNext = nextLevel
      ? Math.max(0, Number(nextLevel.minPoints) - lifetimePoints)
      : 0;

    return {
      pct,
      notches,
      ghostPct,
      startName: sortedLevels[0]?.name || "",
      endName: last?.name || "",
      isMax,
      pointsToNext,
    };
  }, [sortedLevels, lifetimePoints, nextLevel]);

  // Контекст профиля — единый объект для всех вкладок.
  const profileData = useMemo(
    () => ({
      user: mergedUser,
      userFullName,
      userGroup,
      userFaculty: userFacultyShort,
      totalPoints,
      lifetimePoints,
      physEdBonus,
      physEdBonusSemester,
      semesterLabel,
      currentLevel,
      nextLevel,
      allLevels: sortedLevels,
      orders,
      achievements: achievementsData,
      logout: handleLogout,
      refreshProfile,
    }),
    [
      mergedUser,
      userFullName,
      userGroup,
      userFacultyShort,
      totalPoints,
      lifetimePoints,
      physEdBonus,
      physEdBonusSemester,
      semesterLabel,
      currentLevel,
      nextLevel,
      sortedLevels,
      orders,
      achievementsData,
      refreshProfile,
    ],
  );

  // Клавиатурная навигация по табам: стрелки + Home/End (WAI-ARIA pattern,
  // automatic activation — фокус и активация переключаются вместе).
  const onTabKeyDown = (e) => {
    const idx = TABS.findIndex((t) => t.key === activeTab);
    let nextKey = null;
    if (e.key === "ArrowRight") {
      nextKey = TABS[(idx + 1) % TABS.length].key;
    } else if (e.key === "ArrowLeft") {
      nextKey = TABS[(idx - 1 + TABS.length) % TABS.length].key;
    } else if (e.key === "Home") {
      nextKey = TABS[0].key;
    } else if (e.key === "End") {
      nextKey = TABS[TABS.length - 1].key;
    }
    if (nextKey) {
      e.preventDefault();
      switchTab(nextKey);
      requestAnimationFrame(() => {
        const el = tabListRef.current?.querySelector(
          `[data-tabkey="${nextKey}"]`,
        );
        el?.focus();
      });
    }
  };

  if (loading || profileLoading || levelsLoading || ordersLoading) {
    return (
      <div className={styles.profilePage}>
        <ProfileSkeleton />
      </div>
    );
  }

  const levelColor = currentLevel?.color || "#003465";
  const tier = getLevelTier(currentLevel, sortedLevels);
  const bonusPercent = Number(currentLevel?.bonusPercent) || 0;
  const isStartLevel =
    !tier && (!currentLevel || Number(currentLevel?.minPoints) === 0);

  return (
    <div className={styles.profilePage}>
      <header className={styles.profileHeader}>
        <span className={styles.profileKicker}>
          Клуб «Сибирские Львы» · ТПУ
        </span>
        <h1 className={styles.profileTitle}>Личный кабинет спортсмена</h1>
        <p className={styles.profileSubtitle}>
          {userFullName}
          {userGroup !== "—" ? ` · ${userGroup}` : ""}
          {userFacultyShort !== "—" ? ` · ${userFacultyShort}` : ""}
        </p>
      </header>

      {/* КЛУБНАЯ КАРТА */}
      <div className={styles.cardStage}>
        <article className={styles.clubCard} aria-label="Клубная карта уровня">
          <LionWatermark className={styles.clubCardWatermark} />

          {/* Полоса ступени — единственное место с level.color */}
          <div
            className={styles.levelStripe}
            style={{ background: levelColor }}
            aria-hidden="true"
          />

          {/* Левое поле — личность уровня */}
          <div className={styles.clubCardIdentity}>
            <div className={styles.identityTier}>
              <span
                className={
                  tier
                    ? styles.identityTierMark
                    : `${styles.identityTierMark} ${styles.identityTierMarkBlank}`
                }
                aria-hidden="true"
              >
                {tier || ""}
              </span>
              <span>
                {isStartLevel
                  ? "Стартовая ступень"
                  : tier
                    ? `Ступень ${tier}`
                    : "Текущий уровень"}
              </span>
            </div>
            <h2 className={styles.levelName}>
              {currentLevel?.name || "Регистрация в клубе"}
            </h2>
            <p className={styles.levelNameMuted}>
              {nextLevel
                ? `Следующая ступень — ${nextLevel.name}`
                : "Достигнут максимальный уровень программы"}
            </p>

            <dl className={styles.requisites}>
              <div className={styles.reqRow}>
                <dt className={styles.reqLabel}>Группа</dt>
                <dd className={styles.reqValue}>{userGroup}</dd>
              </div>
              <div className={styles.reqRow}>
                <dt className={styles.reqLabel}>Институт</dt>
                <dd className={styles.reqValue}>{userFacultyShort}</dd>
              </div>
              <div className={styles.reqRow}>
                <dt className={styles.reqLabel}>Статус</dt>
                <dd className={styles.reqValue}>Учащийся ТПУ</dd>
              </div>
              <div className={styles.reqRow}>
                <dt className={styles.reqLabel}>Бонус к физ-ре</dt>
                <dd className={styles.reqValue}>+{bonusPercent}%</dd>
              </div>
            </dl>
          </div>

          {/* Правое поле — баланс по смыслам */}
          <div className={styles.balanceBlock}>
            <div className={styles.balanceAvailable}>
              <span className={styles.balanceAvailableLabel}>
                Доступно к трате
              </span>
              <span className={styles.balanceAvailableValue}>
                {totalPoints.toLocaleString("ru-RU")}
                <span className={styles.balanceAvailableUnit}>
                  {pluralizePoints(totalPoints)}
                </span>
              </span>
            </div>
            <div className={styles.balanceLifetime}>
              <span className={styles.balanceLifetimeLabel}>
                Заработано за всё время
              </span>
              <span className={styles.balanceLifetimeValue}>
                {lifetimePoints.toLocaleString("ru-RU")}{" "}
                {pluralizePoints(lifetimePoints)}
              </span>
              <span className={styles.balanceLifetimeSub}>
                определяет уровень — не тратится в магазине
              </span>
            </div>
          </div>

          {/* Печать «+N% к зачёту по физ-ре» — свисает с нижнего края карты.
              LR7 [I.06.01]: рядом — накопленный бонус за семестр. */}
          <div
            className={styles.peStamp}
            aria-label={
              `Бонус к зачёту по физической культуре: ${bonusPercent} процентов` +
              (physEdBonusSemester > 0
                ? `, накоплено за семестр: ${formatBonus(physEdBonusSemester)} баллов`
                : "")
            }
            title={
              physEdBonusSemester > 0
                ? `+${bonusPercent}% к зачёту · ${formatBonus(physEdBonusSemester)} ${pluralizePoints(Math.round(physEdBonusSemester))} за семестр${physEdBonus > 0 ? ` · всего ${formatBonus(physEdBonus)}` : ""}`
                : `Бонус к зачёту по физической культуре: +${bonusPercent}%`
            }
          >
            <span className={styles.peStampValue}>+{bonusPercent}%</span>
            <span className={styles.peStampText}>к зачёту по физ-ре</span>
            {physEdBonusSemester > 0 && (
              <>
                <span className={styles.peStampDivider} aria-hidden="true" />
                <span className={styles.peStampSub}>
                  <span className={styles.peStampSubValue}>
                    {formatBonus(physEdBonusSemester)}
                  </span>
                  <span className={styles.peStampSubLabel}>
                    за семестр,{" "}
                    {pluralizePoints(Math.round(physEdBonusSemester))}
                  </span>
                </span>
              </>
            )}
          </div>
        </article>
      </div>

      {/* ПРОГРЕСС-БАР */}
      <div className={styles.progressWrap}>
        <div className={styles.progressHeader}>
          <span className={styles.progressTitle}>
            Прогресс по уровням программы
          </span>
          {progress.isMax ? (
            <span className={styles.progressDelta}>
              <span className={styles.progressDeltaStrong}>
                Максимальный уровень
              </span>
              {" · "}
              {lifetimePoints.toLocaleString("ru-RU")}{" "}
              {pluralizePoints(lifetimePoints)} за всё время
            </span>
          ) : (
            <span className={styles.progressDelta}>
              До «{nextLevel?.name}» —{" "}
              <span className={styles.progressDeltaStrong}>
                {progress.pointsToNext.toLocaleString("ru-RU")}{" "}
                {pluralizePoints(progress.pointsToNext)}
              </span>
            </span>
          )}
        </div>

        <div className={styles.progressTrackWrap}>
          <div
            className={styles.progressTrack}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress.pct)}
            aria-label={
              progress.isMax
                ? "Достигнут максимальный уровень программы"
                : `Прогресс до уровня «${nextLevel?.name || ""}»: ${Math.round(
                    progress.pct,
                  )}%`
            }
          >
            <div
              className={styles.progressFill}
              style={{ width: `${Math.max(2, progress.pct)}%` }}
            />
            {progress.notches.map((n, i) => (
              <span
                key={`notch-${i}`}
                className={styles.progressNotch}
                style={{ left: `${n.pct}%` }}
                aria-hidden="true"
              />
            ))}
            {progress.ghostPct !== null &&
              Number.isFinite(progress.ghostPct) && (
                <span
                  className={styles.progressGhost}
                  style={{ left: `${progress.ghostPct}%` }}
                  aria-hidden="true"
                  title={`Порог «${nextLevel?.name}»`}
                />
              )}
          </div>
          <div className={styles.progressLabels}>
            <span className={styles.progressLabelCurrent}>
              {progress.startName}
            </span>
            <span className={styles.progressLabelNext}>{progress.endName}</span>
          </div>
        </div>
      </div>

      {/* ВКЛАДКИ */}
      <div className={styles.tabsSection} data-search-scroll="profile-tabs">
        <div
          ref={tabListRef}
          className={styles.tabList}
          role="tablist"
          aria-label="Разделы личного кабинета"
          onKeyDown={onTabKeyDown}
        >
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            const Icon = tab.Icon;
            const counter =
              tab.key === "achievements"
                ? counters.achievements.earned
                : tab.key === "orders"
                  ? counters.orders
                  : null;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                id={`tab-${tab.key}`}
                data-tabkey={tab.key}
                aria-selected={isActive}
                aria-controls="profile-tab-content"
                tabIndex={isActive ? 0 : -1}
                className={`${styles.tab} ${isActive ? styles.tabActive : ""}`}
                onClick={() => switchTab(tab.key)}
              >
                <span className={styles.tabIcon} aria-hidden="true">
                  <Icon size={16} />
                </span>
                <span className={styles.tabLabel}>{tab.label}</span>
                {counter !== null && (
                  <span
                    aria-hidden="true"
                    className={`${styles.tabCounter} ${
                      isActive ? styles.tabCounterActive : ""
                    }`}
                  >
                    {counter}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div
        id="profile-tab-content"
        className={styles.tabPanel}
        role="tabpanel"
        aria-labelledby={`tab-${activeTab}`}
        data-search-scroll="profile-panel"
      >
        <ProfileDataProvider value={profileData}>
          {activeTab === "overview" && <OverviewTab />}
          {activeTab === "achievements" && <AchievementsTab />}
          {activeTab === "points" && <PointsTab />}
          {activeTab === "orders" && <OrdersTab />}
          {activeTab === "settings" && <SettingsTab />}
        </ProfileDataProvider>
      </div>
    </div>
  );
}

export default ProfilePage;
