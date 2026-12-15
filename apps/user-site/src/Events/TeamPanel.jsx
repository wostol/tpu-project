import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../auth/apiClient";
import useAuth from "../auth/useAuth";
import styles from "./TeamPanel.module.css";

/**
 * TeamPanel — секция команд на странице мероприятия.
 * Функция: регистрация команды с капитаном + одобрение заявок.
 *
 *   - капитан создаёт команду (POST /events/:id/teams) → авто-одобрен +
 *     isCaptain + авто-регистрация на мероприятие;
 *   - пользователь подаёт заявку (POST /teams/:id/join, pending);
 *   - капитан одобряет (POST /teams/:id/members/:userId/approve → approved +
 *     авто-регистрация) / отклоняет (reject);
 *   - выйти из команды / распустить (DELETE /teams/:id/leave);
 *   - капитану — бонус +30 баллов при начислении за событие
 *     (фиксируется через TeamMember.isCaptain).
 *
 * props:
 *   eventId — ID мероприятия;
 *   onTeamsChanged — колбэк EventDetail: после любого изменения состава
 *     тихо перезагрузить событие (myTeam/isRegistered в карточке записи
 *     актуальны сразу — без этого кнопка «Записаться» оставалась активной
 *     после создания команды, багфикс).
 */
const TeamPanel = ({ eventId, onTeamsChanged }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(null); // `${action}:${teamId}:${userId?}`
  const [error, setError] = useState(null);

  const refresh = useCallback(async () => {
    try {
      const data = await apiRequest(`/events/${eventId}/teams`, {
        method: "GET",
      });
      setTeams(Array.isArray(data) ? data : []);
      setError(null);
    } catch (e) {
      setError(e.message || "Не удалось загрузить команды");
      setTeams([]);
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    setLoading(true);
    refresh();
  }, [refresh]);

  const createTeam = async () => {
    const name = newName.trim();
    if (!name) return;
    setCreating(true);
    setError(null);
    try {
      await apiRequest(`/events/${eventId}/teams`, {
        method: "POST",
        body: JSON.stringify({ name }),
      });
      setNewName("");
      await refresh();
      // Карточка записи должна сразу увидеть myTeam капитана —
      // иначе кнопка «Записаться» остаётся активной (багфикс).
      onTeamsChanged?.();
    } catch (e) {
      setError(e.message || "Не удалось создать команду");
    } finally {
      setCreating(false);
    }
  };

  const joinTeam = async (teamId) => {
    setBusy(`join:${teamId}`);
    try {
      await apiRequest(`/teams/${teamId}/join`, { method: "POST" });
      await refresh();
      // myTeam появилось — карточка записи переключается на статус заявки.
      onTeamsChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const approveMember = async (teamId, userId) => {
    setBusy(`approve:${teamId}:${userId}`);
    try {
      await apiRequest(`/teams/${teamId}/members/${userId}/approve`, {
        method: "POST",
      });
      await refresh();
      onTeamsChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const rejectMember = async (teamId, userId) => {
    setBusy(`reject:${teamId}:${userId}`);
    try {
      await apiRequest(`/teams/${teamId}/members/${userId}/reject`, {
        method: "POST",
      });
      await refresh();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const leaveTeam = async (teamId, isCaptain) => {
    setBusy(`leave:${teamId}`);
    try {
      await apiRequest(`/teams/${teamId}/leave`, { method: "DELETE" });
      await refresh();
      // После выхода myTeam пропадает — карточка записи возвращает форму
      // (или статус другой команды), составы и счётчики — актуальны.
      onTeamsChanged?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const myId = user?.id;
  const iAmCaptain = (t) => t.captainId === myId;

  return (
    <section className={styles.panel} aria-label="Команды">
      <div className={styles.head}>
        <h3 className={styles.title}>Команды</h3>
        <p className={styles.hint}>
          Капитан создаёт команду, участники подают заявку, капитан одобряет.
          Капитану — бонус +30 баллов.
        </p>
      </div>

      {error && <div className={styles.error}>{error}</div>}

      {/* Создание команды */}
      {myId ? (
        <div className={styles.createRow}>
          <input
            className={styles.input}
            placeholder="Название команды (например, «Сборная ИШИТР»)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !creating && createTeam()}
            maxLength={60}
          />
          <button
            className={styles.createBtn}
            onClick={createTeam}
            disabled={creating || !newName.trim()}
          >
            {creating ? "Создаём…" : "Создать команду"}
          </button>
        </div>
      ) : (
        <div className={styles.loginGate}>
          <span>Войдите, чтобы создать команду или подать заявку.</span>
          <button
            className={styles.loginBtn}
            onClick={() => navigate("/dev-login")}
          >
            Войти
          </button>
        </div>
      )}

      {/* Список команд */}
      {loading ? (
        <p className={styles.empty}>Загрузка команд…</p>
      ) : teams.length === 0 ? (
        <p className={styles.empty}>
          Команд пока нет. Станьте первым капитаном — создайте команду.
        </p>
      ) : (
        <div className={styles.list}>
          {teams.map((t) => {
            const mine = t.myMembership;
            const captain = iAmCaptain(t);
            const pending = (t.members || []).filter(
              (m) => m.status === "pending",
            );
            const approved = (t.members || []).filter(
              (m) => m.status === "approved",
            );
            return (
              <div key={t.id} className={styles.teamCard}>
                <div className={styles.teamHead}>
                  <div>
                    <div className={styles.teamName}>{t.name}</div>
                    <div className={styles.teamMeta}>
                      Капитан: {t.captainName} · {approved.length} участн.
                      {pending.length > 0 && captain
                        ? ` · ${pending.length} заявок`
                        : ""}
                    </div>
                  </div>
                  <div className={styles.teamActions}>
                    {myId && !mine && (
                      <button
                        className={styles.btnGhost}
                        onClick={() => joinTeam(t.id)}
                        disabled={busy !== null}
                      >
                        {busy === `join:${t.id}` ? "…" : "Вступить"}
                      </button>
                    )}
                    {mine && !mine.isCaptain && (
                      <span className={styles.badge}>
                        {mine.status === "pending"
                          ? "Заявка рассматривается"
                          : mine.status === "approved"
                            ? "Вы в команде"
                            : "Можно подать заявку повторно"}
                      </span>
                    )}
                    {mine && !mine.isCaptain && mine.status === "approved" && (
                      <button
                        className={styles.btnGhost}
                        onClick={() => leaveTeam(t.id, false)}
                        disabled={busy !== null}
                      >
                        Выйти из команды
                      </button>
                    )}
                    {captain && (
                      <button
                        className={styles.btnGhost}
                        onClick={() => leaveTeam(t.id, true)}
                        disabled={busy !== null}
                      >
                        {busy === `leave:${t.id}` ? "…" : "Распустить команду"}
                      </button>
                    )}
                  </div>
                </div>

                {approved.length > 0 && (
                  <div className={styles.roster}>
                    {approved.map((m) => (
                      <span key={m.id} className={styles.memberTag}>
                        {m.isCaptain ? "★ " : ""}
                        {m.userName}
                        {m.isCaptain ? " · капитан" : ""}
                      </span>
                    ))}
                  </div>
                )}

                {captain && pending.length > 0 && (
                  <div className={styles.requests}>
                    <div className={styles.requestsTitle}>
                      Заявки на вступление:
                    </div>
                    {pending.map((m) => (
                      <div key={m.id} className={styles.requestRow}>
                        <span>{m.userName}</span>
                        <div className={styles.requestBtns}>
                          <button
                            className={styles.btnPrimary}
                            onClick={() => approveMember(t.id, m.userId)}
                            disabled={busy !== null}
                          >
                            {busy === `approve:${t.id}:${m.userId}`
                              ? "…"
                              : "Одобрить"}
                          </button>
                          <button
                            className={styles.btnGhost}
                            onClick={() => rejectMember(t.id, m.userId)}
                            disabled={busy !== null}
                          >
                            {busy === `reject:${t.id}:${m.userId}`
                              ? "…"
                              : "Отклонить"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default TeamPanel;
