import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./TeamsTab.module.css";
import { useProfileData } from "../ProfileDataContext";
import { apiList, apiRequest } from "../../auth/apiClient";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import { teamMemberStatusMeta } from "../../lib/statuses";
import { formatDateRu } from "../../lib/format";
import {
  Check,
  X,
  ArrowRight,
  Users,
  Flag,
  Retry,
  ChevronRight,
} from "./icons";

/*
 * Вкладка «Команды» — заявка и состав (UX-спека, раздел 5).
 *
 * «Я капитан» — мои команды на событиях: название, событие, дата,
 * состав (N из min–max, эффективные значения из teamConfig события),
 * заявки в ожидании с действиями [Одобрить] / [Отклонить].
 *
 * «Я в команде» — членства: статус (pending/approved…), кто решил и
 * когда (decidedAt + имя капитана), [Выйти] с подтверждением (слот
 * освобождается; повторное вступление — новая заявка).
 *
 * Создание команды — НЕ здесь: источник действия там, где контекст,
 * на странице события (TeamPanel); вкладка даёт ссылку «Создать
 * команду на «…»» на ближайшее событие с командами.
 *
 * Правила: капитанство — факт команды (Team.captainId), не роль
 * пользователя; rejected/left — история, не ошибка; min/max состава —
 * эффективные значения (переопределение события, иначе дефолт вида
 * спорта) из GET /events/my.
 *
 * GET /teams/my существует давно — UI отсутствовал (таблица «что нужен
 * бэкенд» UX-спеки). Теперь есть.
 */

const TeamsTab = () => {
  const { teams, teamsError, reloadTeams, user } = useProfileData();

  /* Эффективные составы (min–max) и ближайшее событие с командами —
   * из GET /events/my (там teamConfig уже вычислен бэкендом). */
  const [myEvents, setMyEvents] = useState(null);

  useEffect(() => {
    let alive = true;
    apiList("/events/my")
      .then(({ items }) => alive && setMyEvents(items))
      .catch(() => alive && setMyEvents([]));
    return () => {
      alive = false;
    };
  }, []);

  const teamConfigByEventId = useMemo(() => {
    const map = new Map();
    (myEvents ?? []).forEach((e) => {
      map.set(Number(e.id), e.teamConfig ?? null);
    });
    return map;
  }, [myEvents]);

  const sizeLabel = (team) => {
    const cfg = teamConfigByEventId.get(Number(team.eventId));
    if (!cfg || !cfg.allowTeams) return null;
    const { minSize, maxSize } = cfg;
    if (minSize && maxSize) {
      return minSize === maxSize
        ? `${minSize} чел.`
        : `${minSize}–${maxSize} чел.`;
    }
    if (minSize || maxSize) return `от ${minSize ?? maxSize} чел.`;
    return "состав уточняется";
  };

  /* Ближайшее событие с командами — для ссылки «Создать команду». */
  const teamableEvent = useMemo(() => {
    const now = new Date();
    return (myEvents ?? [])
      .filter(
        (e) =>
          e.teamConfig?.allowTeams && !e.myTeam && new Date(e.startDate) > now,
      )
      .sort((a, b) => new Date(a.startDate) - new Date(b.startDate))[0];
  }, [myEvents]);

  /* Разделение: капитан / участник. Капитанство — факт команды. */
  const { asCaptain, asMember } = useMemo(() => {
    const list = Array.isArray(teams) ? teams : [];
    const captains = [];
    const members = [];
    for (const t of list) {
      if (t.myMembership?.isCaptain || t.captainId === user?.id) {
        captains.push(t);
      } else {
        members.push(t);
      }
    }
    return { asCaptain: captains, asMember: members };
  }, [teams, user?.id]);

  /* Заявки, ждущие решения капитана. */
  const pendingRequests = useMemo(
    () =>
      asCaptain.flatMap((team) =>
        (team.members ?? [])
          .filter((m) => m.status === "pending")
          .map((m) => ({ team, member: m })),
      ),
    [asCaptain],
  );

  /* ── Действия капитана: одобрить / отклонить заявку ─────────────────── */
  const [busyKey, setBusyKey] = useState(null);
  const [actionError, setActionError] = useState(null);

  const decide = async (team, member, decision) => {
    const key = `${decision}:${team.id}:${member.userId}`;
    setBusyKey(key);
    setActionError(null);
    try {
      await apiRequest(
        `/teams/${team.id}/members/${member.userId}/${decision}`,
        { method: "POST" },
      );
      await reloadTeams();
    } catch (e) {
      setActionError(e?.message || "Не удалось выполнить действие");
    } finally {
      setBusyKey(null);
    }
  };

  /* ── Выход из команды ────────────────────────────────────────────────── */
  const [leaveDialog, setLeaveDialog] = useState(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [leaveError, setLeaveError] = useState(null);

  const confirmLeave = async () => {
    if (!leaveDialog || leaveBusy) return;
    setLeaveBusy(true);
    setLeaveError(null);
    try {
      await apiRequest(`/teams/${leaveDialog.id}/leave`, { method: "DELETE" });
      setLeaveDialog(null);
      await reloadTeams();
    } catch (e) {
      setLeaveError(e?.message || "Не удалось выйти из команды");
    } finally {
      setLeaveBusy(false);
    }
  };

  /* ── Состояния: скелетон / ошибка / пусто / данные ───────────────────── */

  if (teams === null) {
    return (
      <div className={styles.teamsTab} aria-busy="true" aria-live="polite">
        {[0, 1].map((i) => (
          <span
            key={i}
            className={`${styles.skeleton} ${styles.skeletonCard}`}
          />
        ))}
      </div>
    );
  }

  if (teamsError) {
    return (
      <div className={styles.teamsTab}>
        <div className={styles.teamsError} role="alert">
          <p className={styles.teamsErrorText}>
            Не удалось загрузить команды: {teamsError}
          </p>
          <button
            type="button"
            className={styles.teamsErrorRetry}
            onClick={reloadTeams}
          >
            <Retry size={13} /> Повторить
          </button>
        </div>
      </div>
    );
  }

  const isEmpty = asCaptain.length === 0 && asMember.length === 0;

  return (
    <div className={styles.teamsTab}>
      {actionError && (
        <p className={styles.actionError} role="alert">
          {actionError}
        </p>
      )}

      {isEmpty && (
        <div className={styles.teamsEmpty}>
          <h2 className={styles.teamsEmptyTitle}>Пока без команды</h2>
          <p className={styles.teamsEmptyText}>
            Команды собираются на странице мероприятия: выберите событие с
            командным форматом и создайте команду как капитан или подайте заявку
            в существующую.
          </p>
          <Link to="/events" className={styles.teamsEmptyCta}>
            К афише мероприятий
            <ArrowRight size={14} />
          </Link>
        </div>
      )}

      {/* ── Я КАПИТАН ───────────────────────────────────────────────────── */}
      {asCaptain.length > 0 && (
        <section
          className={styles.teamsSection}
          aria-label="Мои команды (капитан)"
        >
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>
              <Flag size={15} /> Я капитан
              {pendingRequests.length > 0 && (
                <span className={styles.pendingBadge}>
                  {pendingRequests.length}
                </span>
              )}
            </h2>
          </div>

          <ul className={styles.teamList}>
            {asCaptain.map((team) => {
              const size = sizeLabel(team);
              const pending = (team.members ?? []).filter(
                (m) => m.status === "pending",
              );
              const approved = (team.members ?? []).filter(
                (m) => m.status === "approved",
              );
              return (
                <li key={team.id} className={styles.teamCard}>
                  <div className={styles.teamCardHead}>
                    <div className={styles.teamCardTitles}>
                      <h3 className={styles.teamName}>{team.name}</h3>
                      <Link
                        to={`/event/${team.eventId}`}
                        className={styles.teamEvent}
                      >
                        {team.eventTitle}
                        <ChevronRight size={12} />
                      </Link>
                    </div>
                    <span className={styles.teamSize}>
                      <Users size={13} />
                      {approved.length}
                      {size ? ` из ${size}` : " в составе"}
                    </span>
                  </div>

                  {pending.length > 0 && (
                    <div className={styles.pendingBlock}>
                      <p className={styles.pendingLabel}>Заявки в ожидании</p>
                      <ul className={styles.pendingList}>
                        {pending.map((m) => {
                          const key = `busy:${team.id}:${m.userId}`;
                          return (
                            <li key={m.id} className={styles.pendingRow}>
                              <span className={styles.pendingName}>
                                {m.userName}
                              </span>
                              <span className={styles.pendingDate}>
                                {formatDateRu(m.joinedAt)}
                              </span>
                              <span className={styles.pendingActions}>
                                <button
                                  type="button"
                                  className={styles.approveBtn}
                                  onClick={() => decide(team, m, "approve")}
                                  disabled={busyKey !== null}
                                >
                                  <Check size={12} />
                                  {busyKey === `approve:${team.id}:${m.userId}`
                                    ? "…"
                                    : "Одобрить"}
                                </button>
                                <button
                                  type="button"
                                  className={styles.rejectBtn}
                                  onClick={() => decide(team, m, "reject")}
                                  disabled={busyKey !== null}
                                >
                                  <X size={12} />
                                  {busyKey === `reject:${team.id}:${m.userId}`
                                    ? "…"
                                    : "Отклонить"}
                                </button>
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {approved.length > 0 && (
                    <ul className={styles.memberList}>
                      {approved.map((m) => (
                        <li key={m.id} className={styles.memberRow}>
                          <span className={styles.memberName}>
                            {m.userName}
                            {m.isCaptain && (
                              <span className={styles.captainChip}>
                                капитан
                              </span>
                            )}
                          </span>
                          <span className={styles.memberDate}>
                            в составе с {formatDateRu(m.joinedAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* ── Я В КОМАНДЕ ─────────────────────────────────────────────────── */}
      {asMember.length > 0 && (
        <section
          className={styles.teamsSection}
          aria-label="Членства в командах"
        >
          <div className={styles.sectionHeader}>
            <h2 className={styles.sectionTitle}>
              <Users size={15} /> Я в команде
            </h2>
          </div>

          <ul className={styles.teamList}>
            {asMember.map((team) => {
              const meta = teamMemberStatusMeta(team.myMembership?.status);
              const decidedAt = (team.members ?? []).find(
                (m) => m.userId === user?.id,
              )?.decidedAt;
              return (
                <li key={team.id} className={styles.teamCard}>
                  <div className={styles.teamCardHead}>
                    <div className={styles.teamCardTitles}>
                      <h3 className={styles.teamName}>{team.name}</h3>
                      <Link
                        to={`/event/${team.eventId}`}
                        className={styles.teamEvent}
                      >
                        {team.eventTitle}
                        <ChevronRight size={12} />
                      </Link>
                    </div>
                    <span
                      className={`${styles.membershipStatus} ${
                        styles[`status_${team.myMembership?.status}`] ?? ""
                      }`}
                    >
                      {meta.label}
                    </span>
                  </div>

                  <div className={styles.membershipMeta}>
                    <span className={styles.membershipCaptain}>
                      Капитан: {team.captainName}
                    </span>
                    {decidedAt && (
                      <span className={styles.membershipDecided}>
                        решение капитана — {formatDateRu(decidedAt)}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    className={styles.leaveBtn}
                    onClick={() => {
                      setLeaveError(null);
                      setLeaveDialog(team);
                    }}
                  >
                    Выйти из команды
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* ── Создание команды — на странице события ─────────────────────── */}
      {teamableEvent && (
        <div className={styles.createHint}>
          <p className={styles.createHintText}>
            Командный формат доступен на «{teamableEvent.title}».
          </p>
          <Link
            to={`/event/${teamableEvent.id}`}
            className={styles.createHintLink}
          >
            Создать команду на «{teamableEvent.title}»
            <ArrowRight size={13} />
          </Link>
        </div>
      )}

      {/* Выход из команды: слот освобождается сразу, повторное вступление —
          новая заявка на одобрение капитана, поэтому подтверждение. */}
      <ConfirmDialog
        isOpen={leaveDialog !== null}
        title="Выход из команды"
        destructive
        message={
          leaveDialog
            ? `Выйти из команды «${leaveDialog.name}»? Слот в составе освободится сразу; чтобы вернуться, придётся подать новую заявку и дождаться решения капитана.`
            : ""
        }
        onConfirm={confirmLeave}
        onCancel={() => {
          setLeaveDialog(null);
          setLeaveError(null);
        }}
        confirmText={leaveBusy ? "Выходим…" : "Выйти"}
        cancelText="Остаться"
        isLoading={leaveBusy}
      />
      {leaveError && (
        <p className={styles.actionError} role="alert">
          {leaveError}
        </p>
      )}
    </div>
  );
};

export default TeamsTab;
