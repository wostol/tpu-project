import React, { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import "../pages/tokens.css"; // канонический блок токенов DESIGN.md §12
import useAuth from "../auth/useAuth";
import { apiRequest } from "../auth/apiClient";
import { ProfileSkeleton } from "../components/ui/Skeleton";
import {
  OverviewTab,
  AchievementsTab,
  PointsTab,
  TeamsTab,
  OrdersTab,
  SettingsTab,
} from "./tabs";
import { TabList, TabPanel } from "./TabsPanel.jsx";
import { normalizeLevels } from "../pages/levelsData";
import { useProfile } from "./useProfile";
import { ProfileDataProvider } from "./ProfileDataContext";
import { error as logError } from "../lib/logger";
import {
  Users,
  Medal,
  Star,
  Flag,
  ShoppingBag,
  Settings as SettingsIcon,
  Retry,
} from "./tabs/icons";
import ProfileHero from "./ProfileHero";
import styles from "./ProfileShell.module.css";

/*
  Личный кабинет «Сибирских Львов» — цифровая клубная карта спортсмена.

  Оболочка по концепту v2 («кольцо вокруг герба»):
  • hero-карточка: сцена с гербом-львом в кольце-прогрессе (доля
    lifetimePoints между minPoints текущего и следующего уровня),
    валюты с иерархией (lifetimePoints → звание, totalPoints — зелёный
    «доступно», «бонус к зачёту по физ-ре» — отдельным блоком),
    академ-справка компактной строкой и ОДНА CTA;
  • таб-бар (TabList/TabPanel из TabsPanel.jsx): ink-bar, счётчики из тех же
    запросов, что и контент, клавиатурная навигация ←/→/Home/End,
    активный таб в URL (?tab=) — глубинные ссылки работают;
  • состояния контейнера: загрузка (ProfileSkeleton), ошибка профиля
    (retry), ошибки заказов/команд — флагом в контекст, вкладки рендерят
    свой retry (спека профиля, правило 5).

  Данные: useProfile (GET /profile/me) + authStore + заказы + уровни +
  команды (GET /teams/my). Контракт: баланс = User.totalPoints; уровень =
  по lifetimePoints (totalPoints ≠ lifetimePoints: первая тратится в
  магазине, вторая — накопленный итог, определяющий ступень).

  ФИКС (slop-аудит): удалён импорт LEVELS_FALLBACK — фронтовая копия
  уровней, расходившаяся с БД. Теперь уровень либо приходит с API
  (GET /levels → normalizeLevels), либо показывается честная заглушка.
  Выдуманных данных больше нет — принцип B-006/B-007.
*/

const TABS = [
  { key: "overview", label: "Обзор", Icon: Users },
  { key: "points", label: "Баллы", Icon: Star },
  { key: "achievements", label: "Достижения", Icon: Medal },
  { key: "teams", label: "Команды", Icon: Flag },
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
  const switchTab = (key) => {
    setSearchParams(key === "overview" ? {} : { tab: key }, { replace: true });
  };

  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState(null);
  const [allLevels, setAllLevels] = useState([]);
  const [levelsLoading, setLevelsLoading] = useState(true);
  const [levelsError, setLevelsError] = useState(null);
  const [teams, setTeams] = useState(null); // null = не загружено
  const [teamsError, setTeamsError] = useState(null);

  const { user, loading, logout } = useAuth();
  const {
    profile,
    loading: profileLoading,
    error: profileError,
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
  const physEdBonus = Number(mergedUser?.physEdBonus) || 0;
  const physEdSemesterRaw = Number(mergedUser?.physEdBonusSemester);
  const physEdBonusSemester = Number.isFinite(physEdSemesterRaw)
    ? physEdSemesterRaw
    : 0;
  const semesterLabel = mergedUser?.semesterLabel || null;

  const fetchOrders = async () => {
    setOrdersLoading(true);
    setOrdersError(null);
    try {
      const data = await apiRequest("/profile/orders");
      setOrders(Array.isArray(data) ? data : (data?.data ?? []));
    } catch (error) {
      logError("Ошибка загрузки заказов:", error);
      setOrdersError(error?.message || "Не удалось загрузить заказы");
      setOrders([]);
    } finally {
      setOrdersLoading(false);
    }
  };

  const fetchTeams = async () => {
    setTeamsError(null);
    try {
      const data = await apiRequest("/teams/my");
      setTeams(Array.isArray(data) ? data : (data?.data ?? []));
    } catch (error) {
      logError("Ошибка загрузки команд:", error);
      setTeamsError(error?.message || "Не удалось загрузить команды");
      setTeams([]);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  useEffect(() => {
    fetchTeams();
  }, []);

  useEffect(() => {
    let alive = true;
    const fetchLevels = async () => {
      setLevelsLoading(true);
      setLevelsError(null);
      try {
        const data = await apiRequest("/levels");
        if (!alive) return;
        const normalized = normalizeLevels(data);
        // Без фолбэка: пустой ответ = пустой список, страница покажет
        // «уровни недоступны» с кнопкой retry. Фейковые данные не
        // подставляем — принцип B-006.
        setAllLevels(normalized);
        if (normalized.length === 0) {
          setLevelsError("Справочник уровней пуст");
        }
      } catch (error) {
        if (!alive) return;
        logError("Ошибка загрузки уровней:", error);
        setAllLevels([]);
        setLevelsError(error?.message || "Не удалось загрузить уровни");
      } finally {
        if (alive) setLevelsLoading(false);
      }
    };
    fetchLevels();
    return () => {
      alive = false;
    };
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

  const retryLevels = () => {
    // Простой re-trigger того же useEffect: сброс состояния и повторный запрос.
    setLevelsLoading(true);
    setLevelsError(null);
    apiRequest("/levels")
      .then((data) => {
        const normalized = normalizeLevels(data);
        setAllLevels(normalized);
        if (normalized.length === 0) {
          setLevelsError("Справочник уровней пуст");
        }
      })
      .catch((error) => {
        logError("Ошибка загрузки уровней:", error);
        setAllLevels([]);
        setLevelsError(error?.message || "Не удалось загрузить уровни");
      })
      .finally(() => setLevelsLoading(false));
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
  const achievementsData = useMemo(
    () =>
      Array.isArray(mergedUser?.achievements) ? mergedUser.achievements : [],
    [mergedUser],
  );

  // История переходов по уровням (B-019: GET /profile/me → levelHistory).
  const levelHistory = useMemo(
    () =>
      Array.isArray(mergedUser?.levelHistory) ? mergedUser.levelHistory : [],
    [mergedUser],
  );

  // Счётчики на табах — из уже загруженных данных, без повторных запросов
  // (спека профиля, правило 9). «Команды» — число заявок, ждущих решения
  // капитана (pendingCount моих команд, где я капитан).
  const counters = useMemo(() => {
    const list = achievementsData || [];
    const earned = list.filter(
      (a) => a.achieved === undefined || a.achieved,
    ).length;
    const levelEarned = sortedLevels.filter(
      (l) => lifetimePoints >= Number(l.minPoints),
    ).length;
    const teamPending = (teams || [])
      .filter((t) => t?.myMembership?.isCaptain)
      .reduce((sum, t) => sum + (Number(t?.pendingCount) || 0), 0);
    return {
      achievements: {
        earned: list.length > 0 ? earned : levelEarned,
        total: list.length,
      },
      orders: (orders || []).length,
      teams: teamPending > 0 ? teamPending : null,
    };
  }, [achievementsData, orders, teams, sortedLevels, lifetimePoints]);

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
      ordersError,
      refreshOrders: fetchOrders,
      teams,
      teamsError,
      refreshTeams: fetchTeams,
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
      ordersError,
      teams,
      teamsError,
      achievementsData,
      refreshProfile,
    ],
  );

  if (loading || profileLoading || levelsLoading || ordersLoading) {
    return (
      <div className={styles.profilePage}>
        <ProfileSkeleton />
      </div>
    );
  }

  // Ошибка профиля без данных — честная панель с retry, а не «пустой»
  // кабинет из фолбэков (спека профиля, правило 5).
  if (profileError && !profile) {
    return (
      <div className={styles.profilePage}>
        <div className={styles.loadError} role="alert">
          <span>
            Не удалось загрузить профиль: {profileError}. Проверьте подключение
            и повторите попытку.
          </span>
          <button
            type="button"
            className={styles.loadErrorButton}
            onClick={refreshProfile}
          >
            <Retry size={13} />
            Повторить
          </button>
        </div>
      </div>
    );
  }

  // Ошибка уровней без данных — отдельная панель. Контент профиля всё
  // равно показывается (уровень — лишь часть данных), но hero-карточка
  // получает понятное сообщение вместо сломанного кольца.
  const levelsUnavailable = levelsError && sortedLevels.length === 0;

  const bonusPercent = Number(currentLevel?.bonusPercent) || 0;

  const tabsWithCounters = TABS.map((tab) => ({
    ...tab,
    counter:
      tab.key === "achievements"
        ? counters.achievements.earned
        : tab.key === "orders"
          ? counters.orders
          : tab.key === "teams"
            ? counters.teams
            : null,
  }));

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
        levelsError={levelsUnavailable ? levelsError : null}
        onRetryLevels={retryLevels}
      />

      {/* ВКЛАДКИ */}
      <div className={styles.tabsSection} data-search-scroll="profile-tabs">
        <TabList
          tabs={tabsWithCounters}
          activeKey={activeTab}
          onChange={switchTab}
          ariaLabel="Разделы личного кабинета"
          controlsId="profile-tab-content"
        />
      </div>

      <TabPanel
        id="profile-tab-content"
        labelledBy={`tab-${activeTab}`}
        className={styles.tabPanel}
        data-search-scroll="profile-panel"
      >
        <ProfileDataProvider value={profileData}>
          {activeTab === "overview" && <OverviewTab />}
          {activeTab === "points" && <PointsTab />}
          {activeTab === "achievements" && <AchievementsTab />}
          {activeTab === "teams" && <TeamsTab />}
          {activeTab === "orders" && <OrdersTab />}
          {activeTab === "settings" && <SettingsTab />}
        </ProfileDataProvider>
      </TabPanel>
    </div>
  );
}

export default ProfilePage;
