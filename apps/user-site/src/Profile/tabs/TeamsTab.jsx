import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./TeamsTab.module.css";
import { apiRequest } from "../../auth/apiClient";
import { useProfileData } from "../ProfileDataContext";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import { formatEventDate } from "./pointsUtils";
// Иконки — только функциональные (стрелка, Retry): глифы у подписей
// убраны вместе с SVG-избытком (ревью табов).
import { ArrowRight, Retry } from "./icons";
import useTabEntrance from "./useTabEntrance";

/*
 * Вкладка «Команды» — заявка и состав (UI/UX-спека профиля, §5).
 *
 * Цель: управление командой без админ-терминологии.
 *   - «Я капитан»: мои команды — состав (N участников + M заявок),
 *     одобрение/отклонение заявок (счётчик pending дублируется на табе);
 *   - «Я в команде»: членства — статус (pending/approved/rejected/left),
 *     кто решил и когда, [Выйти] через ConfirmDialog с конкретными
 *     кнопками («Покинуть команду» / «Остаться», §8.10);
 *   - создание команды — НЕ здесь: источник действия на странице
 *     мероприятия, отсюда только ссылка.
 *
 * Данные: GET /teams/my (контекст ProfilePage — тот же запрос кормит
 * счётчик таба, без повторов, спека правило 9). Мутации:
 *   POST /teams/:id/members/:userId/approve|reject, DELETE /teams/:id/leave —
 * после каждой обновляем список одним refreshTeams().
 *
 * rejected/left — история, а не ошибка (спека §5): показываем нейтральным
 * тоном. Статус не кодируется только цветом: текст + тон (§10).
 */

const MEMBERSHIP_META = {
  pending: { label: "Заявка рассматривается капитаном", tone: "waiting" },
  approved: { label: "Вы в команде", tone: "ok" },
  rejected: { label: "Капитан отклонил заявку", tone: "history" },
  left: { label: "Вы вышли из команды", tone: "history" },
};

const MEMBER_STATUS_LABELS = {
  pending: "Заявка",
  approved: "В составе",
  rejected: "Отклонён",
  left: "Покинул команду",
};

const pluralizeRu = (n, one, few, many) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
};

const membersWord = (n) =>
  pluralizeRu(n, "участник", "участника", "участников");
const requestsWord = (n) => pluralizeRu(n, "заявка", "заявки", "заявок");

const TeamsTab = () => {
  const entranceRef = useTabEntrance();
  const { teams, teamsError, refreshTeams, user } = useProfileData();
  const [busyMember, setBusyMember] = useState(null); // `${teamId}:${userId}`
  const [leaveTeam, setLeaveTeam] = useState(null); // команда для ConfirmDialog
  const [leaving, setLeaving] = useState(false);

  const lists = useMemo(() => {
    const safe = Array.isArray(teams) ? teams : [];
    return {
      captain: safe.filter((t) => t?.myMembership?.isCaptain),
      member: safe.filter((t) => t?.myMembership && !t.myMembership.isCaptain),
    };
  }, [teams]);

  /* Решение по заявке: обновляем список одним запросом после мутации. */
  const decide = async (team, member, action) => {
    const key = `${team.id}:${member.userId}`;
    setBusyMember(key);
    try {
      await apiRequest(`/teams/${team.id}/members/${member.userId}/${action}`, {
        method: "POST",
      });
      await refreshTeams?.();
    } catch {
      // ошибка мутации: список не трогаем, кнопки снова доступны
    } finally {
      setBusyMember(null);
    }
  };

  const confirmLeave = async () => {
    if (!leaveTeam) return;
    setLeaving(true);
    try {
      await apiRequest(`/teams/${leaveTeam.id}/leave`, { method: "DELETE" });
      await refreshTeams?.();
      setLeaveTeam(null);
    } catch {
      setLeaveTeam(null);
    } finally {
      setLeaving(false);
    }
  };

  /* --- состояния --- */

  if (teams === null && !teamsError) {
    return (
      <div className={styles.teamsTab} aria-busy="true" aria-live="polite">
        {[0, 1].map((i) => (
          <div key={i} className={styles.skeletonCard}>
            <span
              className={`${styles.skeleton} ${styles.skeletonLine} ${styles.skeletonLineMedium}`}
            />
            <span
              className={`${styles.skeleton} ${styles.skeletonLine} ${styles.skeletonLineShort}`}
            />
            <span className={`${styles.skeleton} ${styles.skeletonBlock}`} />
          </div>
        ))}
      </div>
    );
  }

  if (teamsError && (!teams || teams.length === 0)) {
    return (
      <div className={styles.teamsTab}>
        <div className={styles.retryBar} role="alert">
          <span className={styles.retryBarIcon}>
            <Retry size={16} />
          </span>
          <span>Не удалось загрузить команды: {teamsError}</span>
          <button
            type="button"
            className={styles.retryBtn}
            onClick={() => refreshTeams?.()}
          >
            <Retry size={13} />
            Повторить
          </button>
        </div>
      </div>
    );
  }

  if (lists.captain.length === 0 && lists.member.length === 0) {
    return (
      <div className={styles.teamsTab}>
        <div className={styles.teamsEmpty}>
          <h2 className={styles.teamsEmptyTitle}>Команд пока нет</h2>
          <p className={styles.teamsEmptyText}>
            Команды собираются на странице мероприятия: запишитесь на командный
            старт и создайте свою или подайте заявку в чужую.
          </p>
          <Link to="/events" className={styles.teamsEmptyCta}>
            Найти мероприятие
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    );
  }

  const renderTeamCard = (team, isCaptain) => {
    const membership = team.myMembership;
    // Моя строка в составе — по UUID пользователя (myMembership несёт только
    // статус, decidedAt живёт в записи участника)
    const myEntry = (team.members || []).find((m) => m.userId === user?.id);
    const decidedAt =
      !isCaptain && membership && membership.status !== "pending"
        ? myEntry?.decidedAt
        : null;
    const meta = membership ? MEMBERSHIP_META[membership.status] : null;

    return (
      <article
        key={team.id}
        className={styles.teamCard}
        aria-label={`Команда ${team.name}`}
      >
        <header className={styles.teamHead}>
          <div className={styles.teamHeadMain}>
            <h3 className={styles.teamName}>{team.name}</h3>
            {isCaptain && <span className={styles.captainBadge}>Капитан</span>}
          </div>
          <Link
            to={`/event/${team.eventId}`}
            className={styles.teamEventLink}
            aria-label={
              team.eventTitle
                ? `Открыть мероприятие «${team.eventTitle}»`
                : "Открыть страницу мероприятия"
            }
          >
            {team.eventTitle || "Мероприятие"}
            <ArrowRight size={13} />
          </Link>
        </header>

        <p className={styles.teamComposition}>
          <span>
            {team.approvedCount} {membersWord(team.approvedCount)} в составе
          </span>
          {isCaptain && team.pendingCount > 0 && (
            <span className={styles.teamPending}>
              · {team.pendingCount} {requestsWord(team.pendingCount)} ждут
              решения
            </span>
          )}
        </p>

        {isCaptain ? (
          <ul className={styles.memberList} aria-label="Состав команды">
            {(team.members || []).map((m) => {
              const busy = busyMember === `${team.id}:${m.userId}`;
              return (
                <li key={m.userId} className={styles.memberRow}>
                  <span className={styles.memberName}>{m.userName}</span>
                  {m.isCaptain && (
                    <span className={styles.memberCaptainTag}>капитан</span>
                  )}
                  <span
                    className={`${styles.memberStatus} ${
                      styles[`memberStatus_${m.status}`] || ""
                    }`}
                  >
                    {MEMBER_STATUS_LABELS[m.status] || m.status}
                  </span>
                  {m.status === "pending" && (
                    <span className={styles.memberActions}>
                      <button
                        type="button"
                        className={styles.approveBtn}
                        onClick={() => decide(team, m, "approve")}
                        disabled={busy}
                        aria-label={`Одобрить заявку: ${m.userName}, команда ${team.name}`}
                      >
                        Одобрить
                      </button>
                      <button
                        type="button"
                        className={styles.rejectBtn}
                        onClick={() => decide(team, m, "reject")}
                        disabled={busy}
                        aria-label={`Отклонить заявку: ${m.userName}, команда ${team.name}`}
                      >
                        Отклонить
                      </button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className={styles.membershipBlock}>
            <p
              className={`${styles.membershipStatus} ${
                styles[`membership_${meta?.tone || "waiting"}`] || ""
              }`}
            >
              {meta?.label || "Статус неизвестен"}
            </p>
            <p className={styles.membershipMeta}>
              Капитан: {team.captainName || "—"}
              {decidedAt && (
                <>
                  {" · "}
                  решение принято {formatEventDate(decidedAt)}
                </>
              )}
            </p>
            {membership?.status !== "left" && (
              <button
                type="button"
                className={styles.leaveBtn}
                onClick={() => setLeaveTeam(team)}
              >
                Покинуть команду
              </button>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className={styles.teamsTab} ref={entranceRef}>
      {teamsError && (
        <div className={styles.retryBar} role="alert">
          <span className={styles.retryBarIcon}>
            <Retry size={16} />
          </span>
          <span>Команды могли не обновиться: {teamsError}</span>
          <button
            type="button"
            className={styles.retryBtn}
            onClick={() => refreshTeams?.()}
          >
            <Retry size={13} />
            Повторить
          </button>
        </div>
      )}

      {lists.captain.length > 0 && (
        <section className={styles.teamsSection} aria-label="Мои команды">
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>
              Я капитан
              <span className={styles.sectionCount}>
                {lists.captain.length}
              </span>
            </h2>
          </div>
          {lists.captain.map((team) => renderTeamCard(team, true))}
        </section>
      )}

      {lists.member.length > 0 && (
        <section
          className={styles.teamsSection}
          aria-label="Членство в командах"
        >
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>
              Я в команде
              <span className={styles.sectionCount}>{lists.member.length}</span>
            </h2>
          </div>
          {lists.member.map((team) => renderTeamCard(team, false))}
        </section>
      )}

      <p className={styles.createHint}>
        Создать команду можно на странице мероприятия, куда открыта запись.
      </p>

      <ConfirmDialog
        isOpen={Boolean(leaveTeam)}
        title="Покинуть команду"
        message={
          leaveTeam
            ? `Вы выходите из команды «${leaveTeam.name}». Капитан увидит это в составе команды; слот освободится для другого участника.`
            : ""
        }
        onConfirm={confirmLeave}
        onCancel={() => setLeaveTeam(null)}
        confirmText="Покинуть команду"
        cancelText="Остаться"
      />
    </div>
  );
};

export default TeamsTab;
