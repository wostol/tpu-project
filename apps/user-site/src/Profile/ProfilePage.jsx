import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import useAuth from "../auth/useAuth";
import { apiList } from "../auth/apiClient";
import { ProfileSkeleton } from "../components/ui/Skeleton";
import {
  OverviewTab,
  AchievementsTab,
  PointsTab,
  OrdersTab,
  TeamsTab,
  SettingsTab,
} from "./tabs";
import { useProfile } from "./useProfile";
import { ProfileDataProvider } from "./ProfileDataContext";
import { error as logError } from "../lib/logger";
import {
  Users,
  Medal,
  Star,
  ShoppingBag,
  Flag,
  Settings as SettingsIcon,
} from "./tabs/icons";
import { FINISHED_ORDER_STATUSES } from "../lib/statuses";
import { useTabList } from "../lib/useTabList";
import ProfileHero from "./ProfileHero";
import styles from "./ProfileShell.module.css";

/*
 * Личный кабинет «Сибирских львов» — цифровая клубная карта спортсмена
 * (UX-спека профиля, разделы 0–6).
 *
 * Оболочка:
 *   HERO — клубная карта: герб в кольце-прогресса (единственный визуальный
 *   прогресс на экране), иерархия валют lifetimePoints → totalPoints →
 *   бонус физ-ры, ФИО · группа · факультет и ОДНА CTA.
 *   TAB BAR — sticky, roving tabindex, ←/→/Home/End, ink-bar 200 мс,
 *   счётчики из тех же запросов, что и контент (правило 9), ?tab= в URL.
 *
 * Порядок вкладок — по спеке: Обзор · Баллы · Достижения · Заказы ·
 * Команды · Настройки.
 *
 * Данные: GET /profile/me — единственный источник уровней (levels +
 * level + levelHistory + awardedPrizes + achievements + pdConsent);
 * отдельный запрос /levels отсюда убран (был дублем). Заказы и команды
 * грузятся фоном и НЕ блокируют первый рендер (F13: per-section skeleton),
 * вкладки получают их через контекст со своими состояниями loading/error.
 *
 * CTA hero — каскад по спеке («самый актуальный факт»):
 *   нет предстоящих записей → «Записаться» (афиша);
 *   есть готовый заказ → «Получить заказ» (вкладка заказов);
 *   иначе → «Продолжить в магазине».
 */

const TABS = [
  { key: "overview", label: "Обзор", Icon: Users },
  { key: "points", label: "Баллы", Icon: Star },
  { key: "achievements", label: "Достижения", Icon: Medal },
  { key: "orders", label: "Заказы", Icon: ShoppingBag },
  { key: "teams", label: "Команды", Icon: Flag },
  { key: "settings", label: "Настройки", Icon: SettingsIcon },
];

const TAB_KEYS = TABS.map((t) => t.key);

// Маппинг старых значений ?tab= на новые вкладки
const LEGACY_TAB_MAP = {
  statictick: "points",
  notifications: "settings",
  mypoints: "points",
};

const normalizeTab = (raw) => {
  const t = (raw || "overview").toLowerCase();
  if (TAB_KEYS.includes(t)) return t;
  return LEGACY_TAB_MAP[t] || "overview";
};

/* Уровни из /profile/me приходят snake_case (min_points, bonus_percent) —
 * нормализуем в camelCase один раз, контракту GET /levels. */
const normalizeLevelFields = (l) => ({
  id: l?.id,
  name: l?.name ?? "",
  // /profile/me отдаёт snake_case (min_points), GET /levels — camelCase:
  // принимаем оба (контракты разные у двух эндпоинтов).
  minPoints: Number(l?.minPoints ?? l?.min_points ?? 0),
  bonusPercent: Number(l?.bonusPercent ?? l?.bonus_percent ?? 0),
  color: l?.color || "#003466",
  description: l?.description ?? "",
  prize: l?.prize ?? "",
  code: l?.code ?? null,
});

function ProfilePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = normalizeTab(searchParams.get("tab"));
  const navigate = useNavigate();

  const switchTab = useCallback(
    (key) => {
      setSearchParams(key === "overview" ? {} : { tab: key }, {
        replace: true,
      });
    },
    [setSearchParams],
  );

  const tabsA11y = useTabList({
    keys: TAB_KEYS,
    activeKey: activeTab,
    onActivate: switchTab,
    label: "Разделы личного кабинета",
  });

  const { user, loading, logout } = useAuth();
  const {
    profile,
    loading: profileLoading,
    refresh: refreshProfile,
  } = useProfile();

  /* ── Заказы: фоновая загрузка, ошибка не глотается (F2) ─────────────── */
  const [orders, setOrders] = useState(null); // null = ещё грузится
  const [ordersError, setOrdersError] = useState(null);

  const reloadOrders = useCallback(async () => {
    setOrdersError(null);
    try {
      const { items } = await apiList("/profile/orders");
      setOrders(items);
    } catch (err) {
      logError("Ошибка загрузки заказов:", err);
      setOrdersError(err?.message || "Не удалось загрузить заказы");
    }
  }, []);

  useEffect(() => {
    reloadOrders();
  }, [reloadOrders]);

  /* ── Команды: фоновая загрузка (GET /teams/my — UI раньше отсутствовал) ── */
  const [teams, setTeams] = useState(null);
  const [teamsError, setTeamsError] = useState(null);

  const reloadTeams = useCallback(async () => {
    setTeamsError(null);
    try {
      const { items } = await apiList("/teams/my");
      setTeams(items);
    } catch (err) {
      logError("Ошибка загрузки команд:", err);
      setTeamsError(err?.message || "Не удалось загрузить команды");
    }
  }, []);

  useEffect(() => {
    reloadTeams();
  }, [reloadTeams]);

  const handleLogout = async () => {
    try {
      await logout();
    } catch (err) {
      logError("Ошибка при выходе:", err);
    }
    navigate("/", { replace: true });
  };

  /* Профиль /profile/me — источник всех «личных» полей. Плоские поля
   * (group, faculty) приходят из БД; вложенные ТПУ-данные authStore —
   * только пока профиль не ответил (F36: без угадывающих фолбэков). */
  const profileLevels = useMemo(
    () =>
      (Array.isArray(profile?.levels) ? profile.levels : []).map(
        normalizeLevelFields,
      ),
    [profile],
  );

  const sortedLevels = useMemo(
    () =>
      profileLevels
        .filter((l) => Number.isFinite(l.minPoints))
        .sort((a, b) => a.minPoints - b.minPoints),
    [profileLevels],
  );

  const totalPoints = Number(profile?.totalPoints ?? user?.totalPoints) || 0;
  const lifetimePoints =
    Number(profile?.lifetimePoints ?? user?.lifetimePoints) || 0;

  // Текущий уровень — по lifetimePoints (покупки ступень не снижают).
  // /profile/me отдаёт уже вычисленный level — доверяем ему, а локальный
  // расчёт остаётся страховкой на случай отсутствия поля.
  const currentLevel = useMemo(() => {
    if (profile?.level) {
      const normalized = normalizeLevelFields(profile.level);
      if (sortedLevels.length === 0) return normalized;
      const match = sortedLevels.find((l) => l.id === normalized.id);
      return match ?? normalized;
    }
    const desc = [...sortedLevels].sort((a, b) => b.minPoints - a.minPoints);
    return desc.find((l) => lifetimePoints >= l.minPoints) ?? null;
  }, [profile, sortedLevels, lifetimePoints]);

  const nextLevel = useMemo(
    () => sortedLevels.find((l) => l.minPoints > lifetimePoints) || null,
    [sortedLevels, lifetimePoints],
  );

  const userFullName =
    profile?.fullName ||
    [user?.lastName, user?.firstName, user?.middleName]
      .filter(Boolean)
      .join(" ") ||
    user?.email ||
    "Пользователь";

  const userGroup =
    profile?.group ||
    user?.userInfo?.studyInfo?.data?.studies?.[0]?.gruppa ||
    "—";
  const userFaculty =
    profile?.faculty ||
    user?.userInfo?.studyInfo?.data?.studies?.[0]?.department ||
    "—";

  const ordersList = useMemo(
    () => (Array.isArray(orders) ? orders : []),
    [orders],
  );

  /* CTA-каскад hero (см. комментарий шапки файла). */
  const heroCta = useMemo(() => {
    const hasReadyOrder = ordersList.some((o) => o.status === "ready");
    if (hasReadyOrder) {
      return { label: "Получить заказ", to: "/profile?tab=orders" };
    }
    return { label: "Записаться", to: "/events" };
  }, [ordersList]);

  /* Счётчики вкладок — из тех же запросов, что и контент (правило 9):
   * достижения — полученные; заказы — активные; команды — заявки pending,
   * ждущие решения капитана. */
  const counters = useMemo(() => {
    const earnedAchievements = Array.isArray(profile?.achievements)
      ? profile.achievements.length
      : null;
    const activeOrders = ordersList.filter(
      (o) => !FINISHED_ORDER_STATUSES.includes(o.status),
    ).length;
    const pendingRequests = (Array.isArray(teams) ? teams : []).reduce(
      (sum, t) =>
        sum +
        (t?.myMembership?.isCaptain || t?.captainId === user?.id
          ? Number(t?.pendingCount ?? 0)
          : 0),
      0,
    );
    return {
      achievements: earnedAchievements,
      orders: activeOrders,
      teams: pendingRequests,
    };
  }, [profile, ordersList, teams, user?.id]);

  const profileData = useMemo(
    () => ({
      user: user,
      profile,
      userFullName,
      userGroup,
      userFaculty,
      totalPoints,
      lifetimePoints,
      physEdBonus: Number(profile?.physEdBonus ?? 0) || 0,
      physEdBonusSemester: Number(profile?.physEdBonusSemester ?? 0) || 0,
      semesterLabel: profile?.semesterLabel || null,
      pdConsent: profile?.pdConsent ?? null,
      currentLevel,
      nextLevel,
      allLevels: sortedLevels,
      levelHistory: Array.isArray(profile?.levelHistory)
        ? profile.levelHistory
        : [],
      awardedPrizes: Array.isArray(profile?.awardedPrizes)
        ? profile.awardedPrizes
        : [],
      achievements: Array.isArray(profile?.achievements)
        ? profile.achievements
        : [],
      orders,
      ordersError,
      reloadOrders,
      teams,
      teamsError,
      reloadTeams,
      logout: handleLogout,
      refreshProfile,
    }),
    [
      user,
      profile,
      userFullName,
      userGroup,
      userFaculty,
      totalPoints,
      lifetimePoints,
      currentLevel,
      nextLevel,
      sortedLevels,
      orders,
      ordersError,
      reloadOrders,
      teams,
      teamsError,
      reloadTeams,
      refreshProfile,
    ],
  );

  /* F13: hero и таб-бар рендерятся, как только готов профиль; заказы,
   * команды и счётчики приходят фоном и дополняют вкладки. */
  if (loading || profileLoading) {
    return (
      <div className={styles.profilePage}>
        <ProfileSkeleton />
      </div>
    );
  }

  return (
    <div className={styles.profilePage}>
      {/* HERO-КАРТОЧКА: кольцо вокруг герба + валюты + справка + CTA */}
      <ProfileHero
        userFullName={userFullName}
        userGroup={userGroup}
        userFaculty={userFaculty}
        currentLevel={currentLevel}
        nextLevel={nextLevel}
        allLevels={sortedLevels}
        totalPoints={totalPoints}
        lifetimePoints={lifetimePoints}
        physEdBonus={Number(profile?.physEdBonus ?? 0) || 0}
        physEdBonusSemester={Number(profile?.physEdBonusSemester ?? 0) || 0}
        semesterLabel={profile?.semesterLabel || null}
        cta={heroCta}
      />

      {/* ВКЛАДКИ */}
      <div className={styles.tabsSection} data-search-scroll="profile-tabs">
        <div {...tabsA11y.tablistProps} className={styles.tabList}>
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            const Icon = tab.Icon;
            const counter =
              tab.key === "achievements"
                ? counters.achievements
                : tab.key === "orders"
                  ? counters.orders
                  : tab.key === "teams"
                    ? counters.teams
                    : null;
            return (
              <button
                key={tab.key}
                {...tabsA11y.tabProps(tab.key)}
                className={`${styles.tab} ${isActive ? styles.tabActive : ""}`}
                onClick={() => switchTab(tab.key)}
              >
                <span className={styles.tabIcon} aria-hidden="true">
                  <Icon size={16} />
                </span>
                <span className={styles.tabLabel}>{tab.label}</span>
                {counter !== null && counter !== undefined && counter > 0 && (
                  <span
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
        {...tabsA11y.tabpanelProps(activeTab)}
        className={styles.tabPanel}
        data-search-scroll="profile-panel"
      >
        <ProfileDataProvider value={profileData}>
          {activeTab === "overview" && <OverviewTab />}
          {activeTab === "points" && <PointsTab />}
          {activeTab === "achievements" && <AchievementsTab />}
          {activeTab === "orders" && <OrdersTab />}
          {activeTab === "teams" && <TeamsTab />}
          {activeTab === "settings" && <SettingsTab />}
        </ProfileDataProvider>
      </div>
    </div>
  );
}

export default ProfilePage;
