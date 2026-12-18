import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { apiRequest } from "../auth/apiClient";
import useAuth from "../auth/useAuth";
import styles from "./TeamPanel.module.css";

/* ────────────────────────────────────────────────────────────────────────────
   TeamPanel — собственный full-width этаж команд (аудит P0/Б).
   • счётчик «Команды · N из M» + легенда вместимости из вида спорта;
   • вместимость каждой команды (3/7 + полоска), состояние open/full;
   • моё состояние заявки: pending / approved / не состою;
   • D5: одна команда на событие — «Вступить» дизейблится у остальных;
   • валидация имени с объяснением причины дизейбла кнопки создания;
   • поиск и фильтры появляются, когда команд больше шести;
   • мост из карточки записи (bridgeIntent) фокусирует создание или фильтр.
   ──────────────────────────────────────────────────────────────────────────── */

const NAME_MIN = 3;
const NAME_MAX = 60;
const NAME_ALLOWED = /^[A-Za-zА-Яа-яЁё0-9\s«»"'’.\-№]+$/;

const validateName = (raw) => {
  const name = raw.trim();
  if (!name) return { ok: false, reason: "Введите название команды" };
  if (name.length < NAME_MIN)
    return { ok: false, reason: `Минимум ${NAME_MIN} символа` };
  if (name.length > NAME_MAX)
    return { ok: false, reason: `Максимум ${NAME_MAX} символов` };
  if (!NAME_ALLOWED.test(name))
    return { ok: false, reason: "Только буквы, цифры, пробелы и « » - № ." };
  const letters = name.replace(/[^A-Za-zА-Яа-яЁё]/g, "");
  if (letters.length < 2)
    return { ok: false, reason: "В названии должны быть буквы" };
  if (new Set(letters.toLowerCase()).size < 2)
    return { ok: false, reason: "Название выглядит как случайный набор" };
  return { ok: true, reason: null, name };
};

const pluralize = (n, one, few, many) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return many;
  if (m10 === 1) return one;
  if (m10 >= 2 && m10 <= 4) return few;
  return many;
};

const TeamPanel = ({ eventId, teamConfig, onTeamsChanged, bridgeIntent }) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [confirmLeave, setConfirmLeave] = useState(null);
  const inputRef = useRef(null);
  const panelRef = useRef(null);

  const myId = user?.id;
  const maxSize = teamConfig?.maxSize || null;
  const minSize = teamConfig?.minSize || null;
  const maxTeams = teamConfig?.maxTeams || null;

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

  // Мост из карточки записи: «Создать» фокусирует поле, «Вступить» — фильтр.
  useEffect(() => {
    if (!bridgeIntent) return;
    if (bridgeIntent.type === "create") {
      setFilter("all");
      setTimeout(() => inputRef.current?.focus(), 320);
    } else if (bridgeIntent.type === "join") {
      setFilter("open");
      setTimeout(
        () =>
          panelRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          }),
        60,
      );
    }
  }, [bridgeIntent]);

  const flash = (text) => {
    setNotice(text);
    setTimeout(() => setNotice(null), 3200);
  };

  const myTeam = useMemo(
    () =>
      teams.find(
        (t) =>
          t.myMembership &&
          ["pending", "approved"].includes(t.myMembership.status),
      ) || null,
    [teams],
  );

  const nameCheck = validateName(newName);
  const teamsLimitReached = maxTeams ? teams.length >= maxTeams : false;

  let createBlockedReason = null;
  if (!myId) createBlockedReason = "Войдите, чтобы создать команду";
  else if (myTeam)
    createBlockedReason = "Вы уже состоите в команде этого события";
  else if (teamsLimitReached)
    createBlockedReason = `Лимит команд исчерпан (${maxTeams})`;
  else if (!nameCheck.ok) createBlockedReason = nameCheck.reason;

  const createTeam = async () => {
    if (createBlockedReason || creating) return;
    setCreating(true);
    setError(null);
    try {
      await apiRequest(`/events/${eventId}/teams`, {
        method: "POST",
        body: JSON.stringify({ name: nameCheck.name }),
      });
      setNewName("");
      await refresh();
      onTeamsChanged?.();
      flash("Команда создана — вы капитан и записаны на событие");
    } catch (e) {
      setError(e.message || "Не удалось создать команду");
    } finally {
      setCreating(false);
    }
  };

  const joinTeam = async (teamId) => {
    setBusy(`join:${teamId}`);
    setError(null);
    try {
      await apiRequest(`/teams/${teamId}/join`, { method: "POST" });
      await refresh();
      onTeamsChanged?.();
      flash("Заявка отправлена капитану");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const decide = async (teamId, userId, action) => {
    setBusy(`${action}:${teamId}:${userId}`);
    setError(null);
    try {
      await apiRequest(`/teams/${teamId}/members/${userId}/${action}`, {
        method: "POST",
      });
      await refresh();
      onTeamsChanged?.();
      flash(
        action === "approve"
          ? "Участник одобрен и записан на событие"
          : "Заявка отклонена",
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const leaveTeam = async (teamId) => {
    setBusy(`leave:${teamId}`);
    setError(null);
    try {
      await apiRequest(`/teams/${teamId}/leave`, { method: "DELETE" });
      await refresh();
      onTeamsChanged?.();
      setConfirmLeave(null);
      flash("Вы вышли из команды");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const visibleTeams = useMemo(() => {
    let list = teams.slice();
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (t) =>
          t.name?.toLowerCase().includes(q) ||
          t.captainName?.toLowerCase().includes(q),
      );
    }
    if (filter === "open") {
      list = list.filter((t) => {
        const approved = (t.members || []).filter(
          (m) => m.status === "approved",
        ).length;
        return !maxSize || approved < maxSize;
      });
    } else if (filter === "mine") {
      list = list.filter((t) => t.myMembership);
    }
    // Моя команда — первой, затем свободные, затем набранные.
    return list.sort((a, b) => {
      const aMine = a.myMembership ? 0 : 1;
      const bMine = b.myMembership ? 0 : 1;
      if (aMine !== bMine) return aMine - bMine;
      const aFull = maxSize
        ? (a.members || []).filter((m) => m.status === "approved").length >=
          maxSize
        : false;
      const bFull = maxSize
        ? (b.members || []).filter((m) => m.status === "approved").length >=
          maxSize
        : false;
      return Number(aFull) - Number(bFull);
    });
  }, [teams, query, filter, maxSize]);

  const showSearch = teams.length > 6;
  const capacityLegend =
    minSize && maxSize
      ? minSize === maxSize
        ? `${minSize} чел. в команде`
        : `${minSize}–${maxSize} чел. в команде`
      : maxSize
        ? `до ${maxSize} чел. в команде`
        : "состав уточняется";

  return (
    <section
      className={styles.panel}
      aria-label="Команды мероприятия"
      ref={panelRef}
    >
      <div className={styles.head}>
        <div className={styles.headMain}>
          <h3 className={styles.title}>
            Команды
            <span className={styles.counter}>
              {teams.length}
              {maxTeams ? ` из ${maxTeams}` : ""}
            </span>
          </h3>
          <p className={styles.legend}>
            {capacityLegend}
            {teamConfig?.overridden
              ? " · установлено организатором"
              : " · из вида спорта"}
            {maxSize ? " · состав считается по одобренным" : ""}
          </p>
        </div>
        <span className={styles.bonusChip}>Капитану +30 баллов</span>
      </div>

      {error && (
        <div className={styles.error} role="alert">
          <span>{error}</span>
          <button type="button" className={styles.retry} onClick={refresh}>
            Повторить
          </button>
        </div>
      )}
      {notice && <div className={styles.notice}>{notice}</div>}

      {myId ? (
        <div className={styles.createBlock}>
          <div className={styles.createRow}>
            <input
              ref={inputRef}
              className={styles.input}
              placeholder="Название команды (например, «Сборная ИШИТР»)"
              value={newName}
              onChange={(e) => setNewName(e.target.value.slice(0, NAME_MAX))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !createBlockedReason && !creating)
                  createTeam();
              }}
              maxLength={NAME_MAX}
              aria-label="Название новой команды"
              disabled={Boolean(myTeam) || teamsLimitReached}
            />
            <button
              type="button"
              className={styles.createBtn}
              onClick={createTeam}
              disabled={Boolean(createBlockedReason) || creating}
            >
              {creating ? "Создаём…" : "Создать команду"}
            </button>
          </div>
          <p className={styles.createHint}>
            {createBlockedReason
              ? createBlockedReason
              : `${newName.trim().length}/${NAME_MAX} · капитан записывается на событие автоматически`}
          </p>
        </div>
      ) : (
        <div className={styles.loginGate}>
          <span>Войдите, чтобы создать команду или подать заявку.</span>
          <button
            type="button"
            className={styles.loginBtn}
            onClick={() => navigate("/dev-login")}
          >
            Войти
          </button>
        </div>
      )}

      {showSearch && (
        <div className={styles.toolbar}>
          <input
            className={styles.search}
            type="search"
            placeholder="Поиск по названию или капитану…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Поиск команды"
          />
          <div className={styles.filters}>
            {[
              ["all", "Все"],
              ["open", "Свободные"],
              ["mine", "Моя команда"],
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`${styles.filter} ${filter === key ? styles.filterOn : ""}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className={styles.skeletons}>
          {[0, 1].map((i) => (
            <div key={i} className={styles.skeleton} />
          ))}
        </div>
      ) : teams.length === 0 ? (
        <p className={styles.empty}>
          Команд пока нет. Станьте первым капитаном — создайте команду и
          получите +30 баллов.
        </p>
      ) : visibleTeams.length === 0 ? (
        <p className={styles.empty}>
          Ничего не найдено. Измените запрос или фильтр.
        </p>
      ) : (
        <div className={`${styles.list} ed-scroll`}>
          {visibleTeams.map((t) => {
            const mine = t.myMembership;
            const captain = t.captainId === myId;
            const pending = (t.members || []).filter(
              (m) => m.status === "pending",
            );
            const approved = (t.members || []).filter(
              (m) => m.status === "approved",
            );
            const full = maxSize ? approved.length >= maxSize : false;
            const percent = maxSize
              ? Math.min(100, Math.round((approved.length / maxSize) * 100))
              : 0;
            const blockedByOtherTeam = Boolean(myTeam) && !mine;
            const joinDisabled =
              !myId || blockedByOtherTeam || full || busy !== null;

            let joinTitle = "Подать заявку капитану";
            if (!myId) joinTitle = "Войдите, чтобы подать заявку";
            else if (blockedByOtherTeam)
              joinTitle = "Вы уже в команде этого события";
            else if (full) joinTitle = "Состав набран";

            return (
              <article
                key={t.id}
                className={`${styles.teamCard} ${mine ? styles.teamMine : ""} ${
                  full ? styles.teamFull : ""
                }`}
              >
                <div className={styles.teamHead}>
                  <div className={styles.teamInfo}>
                    <div className={styles.teamNameRow}>
                      <span className={styles.teamName}>{t.name}</span>
                      {mine?.status === "approved" && (
                        <span className={`${styles.state} ${styles.stateOk}`}>
                          Вы в команде
                        </span>
                      )}
                      {mine?.status === "pending" && (
                        <span className={`${styles.state} ${styles.stateWait}`}>
                          Заявка рассматривается
                        </span>
                      )}
                      {full && !mine && (
                        <span className={`${styles.state} ${styles.stateFull}`}>
                          Состав набран
                        </span>
                      )}
                      {!full && !mine && (
                        <span className={`${styles.state} ${styles.stateOpen}`}>
                          Открыт набор
                        </span>
                      )}
                    </div>
                    <div className={styles.teamMeta}>
                      Капитан: {t.captainName}
                      {pending.length > 0 && captain
                        ? ` · ${pending.length} ${pluralize(pending.length, "заявка", "заявки", "заявок")}`
                        : ""}
                    </div>
                    {maxSize && (
                      <div className={styles.capacity}>
                        <span className={styles.capacityText}>
                          {approved.length}/{maxSize}
                        </span>
                        <span className={styles.capacityBar} aria-hidden="true">
                          <span
                            className={styles.capacityFill}
                            style={{ width: `${percent}%` }}
                          />
                        </span>
                        {!full && (
                          <span className={styles.capacityFree}>
                            свободно {maxSize - approved.length}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className={styles.teamActions}>
                    {myId && !mine && (
                      <button
                        type="button"
                        className={styles.btnPrimary}
                        onClick={() => joinTeam(t.id)}
                        disabled={joinDisabled}
                        title={joinTitle}
                      >
                        {busy === `join:${t.id}`
                          ? "…"
                          : full
                            ? "Состав набран"
                            : "Вступить"}
                      </button>
                    )}
                    {mine && mine.status === "pending" && (
                      <button
                        type="button"
                        className={styles.btnGhost}
                        onClick={() => leaveTeam(t.id)}
                        disabled={busy !== null}
                      >
                        {busy === `leave:${t.id}` ? "…" : "Отозвать заявку"}
                      </button>
                    )}
                    {mine && mine.status === "approved" && !captain && (
                      <button
                        type="button"
                        className={styles.btnGhost}
                        onClick={() => setConfirmLeave(t.id)}
                        disabled={busy !== null}
                      >
                        Выйти из команды
                      </button>
                    )}
                    {captain && (
                      <button
                        type="button"
                        className={styles.btnDanger}
                        onClick={() => setConfirmLeave(t.id)}
                        disabled={busy !== null}
                      >
                        Распустить команду
                      </button>
                    )}
                  </div>
                </div>

                {confirmLeave === t.id && (
                  <div className={styles.confirm}>
                    <span>
                      {captain
                        ? "Распустить команду? Состав и заявки будут удалены."
                        : mine?.status === "pending"
                          ? "Отозвать заявку?"
                          : "Выйти из команды? Место освободится."}
                    </span>
                    <div className={styles.confirmBtns}>
                      <button
                        type="button"
                        className={styles.btnDanger}
                        onClick={() => leaveTeam(t.id)}
                        disabled={busy !== null}
                      >
                        {busy === `leave:${t.id}` ? "…" : "Подтвердить"}
                      </button>
                      <button
                        type="button"
                        className={styles.btnGhost}
                        onClick={() => setConfirmLeave(null)}
                        disabled={busy !== null}
                      >
                        Отмена
                      </button>
                    </div>
                  </div>
                )}

                {approved.length > 0 && (
                  <div className={styles.roster}>
                    {approved.map((m) => (
                      <span
                        key={m.id}
                        className={`${styles.memberTag} ${m.isCaptain ? styles.memberCaptain : ""}`}
                      >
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
                      Заявки на вступление
                    </div>
                    {pending.map((m) => (
                      <div key={m.id} className={styles.requestRow}>
                        <span>{m.userName}</span>
                        <div className={styles.requestBtns}>
                          <button
                            type="button"
                            className={styles.btnPrimary}
                            onClick={() => decide(t.id, m.userId, "approve")}
                            disabled={busy !== null || full}
                            title={
                              full
                                ? "Состав набран"
                                : "Одобрить и записать на событие"
                            }
                          >
                            {busy === `approve:${t.id}:${m.userId}`
                              ? "…"
                              : "Одобрить"}
                          </button>
                          <button
                            type="button"
                            className={styles.btnGhost}
                            onClick={() => decide(t.id, m.userId, "reject")}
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
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};

export default TeamPanel;
