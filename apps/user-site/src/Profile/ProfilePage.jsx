import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import useAuth from "../auth/useAuth";
import { apiRequest } from "../auth/apiClient";
import { ProfileSkeleton } from "../components/ui/Skeleton";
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
import { error as logError } from "../lib/logger";
import {
  Users,
  Medal,
  Star,
  ShoppingBag,
  Settings as SettingsIcon,
} from "./tabs/icons";
import ProfileHero from "./ProfileHero";
import styles from "./ProfileShell.module.css";

/*
 * Личный кабинет «Сибирских Львов» — цифровая клубная карта спортсмена.
 *
 * Оболочка по концепту v2 («кольцо вокруг герба»):
 *   - hero-карточка: сцена с гербом-львом в кольце-прогрессе (доля
 *     lifetimePoints между minPoints текущего и следующего уровня),
 *     валюты с иерархией (lifetimePoints → звание, totalPoints — зелёный
 *     «доступно», «бонус к зачёту по физ-ре» — отдельным блоком),
 *     академ-справка компактной строкой и ОДНА CTA;
 *   - линейный бар прогресса из шапки УДАЛЁН — его роль играет кольцо;
 *     полный путь уровней — на вкладке «Достижения» (метро-тропа);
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

  // История переходов по уровням (B-019: GET /profile/me → levelHistory) —
  // даты «получено …» на узлах метро-тропы вкладки «Достижения».
  const levelHistory = useMemo(
    () =>
      Array.isArray(mergedUser?.levelHistory) ? mergedUser.levelHistory : [],
    [mergedUser],
  );

  // Счётчики на табах (без лишних запросов — из уже загруженных данных).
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
      levelHistory,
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
      levelHistory,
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

  const bonusPercent = Number(currentLevel?.bonusPercent) || 0;

  return (
    <div className={styles.profilePage}>
      {/* HERO-КАРТОЧКА: кольцо вокруг герба + валюты + справка + CTA */}
      <ProfileHero
        user={mergedUser}
        userFullName={userFullName}
        userGroup={userGroup}
        userFaculty={userFaculty}
        userFacultyShort={userFacultyShort}
        currentLevel={currentLevel}
        nextLevel={nextLevel}
        allLevels={sortedLevels}
        totalPoints={totalPoints}
        lifetimePoints={lifetimePoints}
        physEdBonus={physEdBonus}
        physEdBonusSemester={physEdBonusSemester}
        semesterLabel={semesterLabel}
        bonusPercent={bonusPercent}
      />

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
