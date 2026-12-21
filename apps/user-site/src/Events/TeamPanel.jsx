import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import useAuth from "../auth/useAuth";
import { useSelectedEvent } from "./eventStore";
import teamsStore, { useTeams, useTeamsLoading } from "./teamsStore";
import { friendlyError } from "../lib/apiErrors";
import { CreateTeamModal, ManageTeamModal } from "./TeamModals";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import styles from "./TeamPanel.module.css";
import gsap from "gsap";

/**
 * TeamPanel — полноширинная секция «Команды и составы» основной колонки,
 * якорь #teams (§1–2 ТЗ).
 *
 * Почему здесь, а не в рельсе: ростер-чипы и действия управления не
 * помещаются в 360px, это вторичный поток после конверсии; рельса
 * остаётся единственным местом решения «как я участвую».
 *
 * Содержимое:
 *   • H2 «Команды» + счётчик-бейдж (live polite) + подстрока состава;
 *   • «Создать команду» (secondary outline navy) в шапке — скрыта, если
 *     пользователь уже в команде, регистрация закрыта или лимит команд;
 *   • инфо-панель solo-пула (identity-tint);
 *   • список карточек команд: статус-чип, капитан, прогресс «5 из 7»
 *     (tabular-nums) + полоса заполнения, чипы участников (капитан —
 *     identity-tint), действие «Вступить» / «Ваша команда» / «Покинуть»;
 *   • пустое состояние «Команд ещё нет»;
 *   • на <480px список участников сворачивается до «+N ещё».
 */

const pluralTeams = (n) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return "команд";
  if (m10 === 1) return "команда";
  if (m10 >= 2 && m10 <= 4) return "команды";
  return "команд";
};

const pluralPersons = (n) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return "человек";
  if (m10 === 1) return "человек";
  if (m10 >= 2 && m10 <= 4) return "человека";
  return "человек";
};

const pluralRequests = (n) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return "заявок";
  if (m10 === 1) return "заявка";
  if (m10 >= 2 && m10 <= 4) return "заявки";
  return "заявок";
};

/** Список длиннее 5–6 строк сворачивается (§6 DESIGN: «Показать все»). */
const COLLAPSED_COUNT = 5;
/** <480px: первые 4 ростер-чипа, остальное — «+N ещё» (§2 ТЗ). */
const MOBILE_CHIPS = 4;

const TeamPanel = ({
  eventId,
  teamConfig,
  registrationClosed,
  isRegistered,
  sportName,
  notify,
  onTeamsChanged,
  bridgeIntent,
  onBridgeHandled,
}) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const teams = useTeams();
  const loading = useTeamsLoading();
  const event = useSelectedEvent();

  const [busy, setBusy] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [rosterExpanded, setRosterExpanded] = useState({});
  const [isPhone, setIsPhone] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  // Confirm «Покинуть команду»: выход отменяет запись на мероприятие
  // (тот же процесс, что и «Отменить запись» в рельсе — REGISTRATION-LOGIC §4).
  const [leaveConfirm, setLeaveConfirm] = useState(false);

  const listRef = useRef(null);
  const sectionRef = useRef(null);
  const revealedRef = useRef(false);

  const myId = user?.id;
  const maxSize = teamConfig?.maxSize ?? null;
  const maxTeams = teamConfig?.maxTeams ?? null;
  const myTeam = event?.myTeam ?? null;
  const allowSolo = Boolean(teamConfig?.allowTeams);

  // <480px — сворачивание ростер-чипов.
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 479px)");
    const update = () => setIsPhone(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Мост из карточки записи: «Создать команду» / «Управлять командой».
  useEffect(() => {
    if (!bridgeIntent) return;
    if (bridgeIntent.type === "create") {
      setCreateOpen(true);
    } else if (bridgeIntent.type === "manage" && myTeam) {
      setManageOpen(true);
    }
    onBridgeHandled?.();
  }, [bridgeIntent, myTeam?.id, onBridgeHandled]);

  // GSAP: одна входная последовательность списка (§5: stagger ≤50ms),
  // только при первой загрузке; reduced-motion выключен.
  useEffect(() => {
    if (loading || revealedRef.current || teams.length === 0) return;
    revealedRef.current = true;
    const ctx = gsap.context(() => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(`.${styles.teamCard}`, {
          autoAlpha: 0,
          y: 14,
          duration: 0.4,
          stagger: 0.05,
          ease: "power2.out",
          clearProps: "all",
        });
      });
    }, listRef);
    return () => ctx.revert();
  }, [loading, teams.length]);

  const myTeamFull = useMemo(
    () => teams.find((t) => myTeam && t.id === myTeam.id) ?? null,
    [teams, myTeam],
  );

  const teamsLimitReached = maxTeams ? teams.length >= maxTeams : false;
  // Кнопка «Создать команду» скрыта (§2 ТЗ): уже в команде / регистрация
  // закрыта / достигнут лимит команд.
  const createHidden =
    Boolean(myTeam) || registrationClosed || teamsLimitReached;

  const rosterNote = useMemo(() => {
    const { minSize, maxSize: mx } = teamConfig ?? {};
    if (minSize && mx) {
      return minSize === mx
        ? `Ростер ${minSize} ${pluralPersons(minSize)}`
        : `Ростер ${minSize}–${mx} ${pluralPersons(mx)}`;
    }
    if (mx) return `Ростер до ${mx} ${pluralPersons(mx)}`;
    return null;
  }, [teamConfig]);

  /* ── Действия ──────────────────────────────────────────────────── */

  const joinTeam = async (team) => {
    if (!myId) {
      navigate("/dev-login");
      return;
    }
    setBusy(`join:${team.id}`);
    try {
      await teamsStore.getState().joinTeam(team.id);
      onTeamsChanged?.();
      notify("Заявка отправлена", `Капитан «${team.name}» рассмотрит её`);
    } catch (err) {
      notify("Не удалось вступить", friendlyError(err), { variant: "error" });
    } finally {
      setBusy(null);
    }
  };

  const leaveTeam = async (team) => {
    setBusy(`leave:${team.id}`);
    try {
      await teamsStore.getState().leaveTeam(team.id);
      onTeamsChanged?.();
      setLeaveConfirm(false);
      notify(
        myTeam?.status === "pending"
          ? "Заявка отозвана"
          : "Вы покинули команду",
        myTeam?.status === "pending"
          ? "Можно выбрать другую команду или записаться индивидуально"
          : "Запись на мероприятие отменена — место освободилось для других игроков",
        { variant: "info", duration: 6000 },
      );
    } catch (err) {
      notify("Не получилось", friendlyError(err), { variant: "error" });
    } finally {
      setBusy(null);
    }
  };

  /* ── Список: своя команда первой, открытые следующие, полные в конце ── */

  const visibleTeams = useMemo(() => {
    const list = teams.slice().sort((a, b) => {
      const aMine = a.id === myTeam?.id ? 0 : 1;
      const bMine = b.id === myTeam?.id ? 0 : 1;
      if (aMine !== bMine) return aMine - bMine;
      const aFull = maxSize ? (a.approvedCount ?? 0) >= maxSize : false;
      const bFull = maxSize ? (b.approvedCount ?? 0) >= maxSize : false;
      return Number(aFull) - Number(bFull);
    });
    return expanded || list.length <= COLLAPSED_COUNT + 1
      ? list
      : list.slice(0, COLLAPSED_COUNT);
  }, [teams, myTeam?.id, maxSize, expanded]);

  const hiddenCount = teams.length - visibleTeams.length;

  const counterText = `Команд: ${teams.length}${maxTeams ? ` из ${maxTeams}` : ""}`;

  return (
    <section
      id="teams"
      className={styles.panel}
      aria-label="Команды и составы"
      ref={sectionRef}
    >
      <div className={styles.head}>
        <div className={styles.headMain}>
          <h2 className={styles.title}>
            Команды
            <span
              className={styles.counter}
              aria-live="polite"
              aria-label={counterText}
            >
              <span className="tnum">{teams.length}</span>
              {maxTeams ? (
                <>
                  {" / "}
                  <span className="tnum">{maxTeams}</span>
                </>
              ) : null}
            </span>
          </h2>
          <p className={styles.legend}>
            {teamConfig?.minSize && teamConfig?.maxSize
              ? `состав ${teamConfig.minSize}–${teamConfig.maxSize} ${pluralPersons(teamConfig.maxSize)}`
              : (rosterNote?.replace("Ростер ", "состав ") ??
                "состав уточняется")}
            {sportName ? ` · вид спорта: ${sportName.toLowerCase()}` : ""}
          </p>
        </div>
        {!createHidden && (
          <button
            type="button"
            className={`${styles.btn} ${styles.btnOutline}`}
            onClick={() =>
              myId ? setCreateOpen(true) : navigate("/dev-login")
            }
          >
            Создать команду
          </button>
        )}
      </div>

      {/* Solo-пул — виден до входа в команду (§2 ТЗ); соло-запись
          живёт в карточке регистрации рельсы — здесь только пояснение. */}
      {allowSolo && !myTeam && !registrationClosed && (
        <p className={styles.soloPanel}>
          {isRegistered
            ? "Вы в пуле одиночных игроков: до дедлайна можно вступить в готовую команду — или организатор соберёт сборную."
            : "Нет команды? Запишитесь индивидуально в карточке регистрации — организатор соберёт команду из одиночных игроков."}
        </p>
      )}

      {loading ? (
        <div className={styles.skeletons} aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className={styles.skeleton} />
          ))}
        </div>
      ) : teams.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>Команд ещё нет</p>
          <p className={styles.emptyText}>
            Создайте первую — станьте капитаном и соберите состав до дедлайна.
          </p>
          {!createHidden && (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnOutline}`}
              onClick={() =>
                myId ? setCreateOpen(true) : navigate("/dev-login")
              }
            >
              Создать команду
            </button>
          )}
        </div>
      ) : (
        <div className={styles.list} ref={listRef} role="list">
          {visibleTeams.map((t) => {
            const mine = myTeam && t.id === myTeam.id;
            const approved = t.approvedCount ?? 0;
            const pending = t.pendingCount ?? 0;
            const full = maxSize ? approved >= maxSize : false;
            const recruitmentClosed = t.isOpen === false;
            const isCaptain = mine && myTeam?.isCaptain;
            const percent = maxSize
              ? Math.min(100, Math.round((approved / maxSize) * 100))
              : 0;

            let joinTitle = "Подать заявку капитану";
            if (!myId) joinTitle = "Войдите, чтобы подать заявку";
            else if (mine) joinTitle = "";
            else if (full) joinTitle = "Состав полон";
            else if (myTeam) joinTitle = "Вы уже в команде этого события";
            else if (recruitmentClosed) joinTitle = "Набор закрыт капитаном";

            const roster = (t.members ?? []).filter(
              (m) => m.status === "approved",
            );
            const chips =
              isPhone && !rosterExpanded[t.id]
                ? roster.slice(0, MOBILE_CHIPS)
                : roster;
            const chipsHidden = roster.length - chips.length;

            return (
              <article
                key={t.id}
                className={`${styles.teamCard} ${mine ? styles.teamMine : ""}`}
                role="listitem"
              >
                <div className={styles.teamHead}>
                  <div className={styles.teamInfo}>
                    <div className={styles.teamNameRow}>
                      <span className={styles.teamName} title={t.name}>
                        {t.name}
                      </span>
                      {/* Статус-чип: green-tint только «Открыт набор» —
                          зелёный = статус, не отделка (§1.2 DESIGN v2). */}
                      {mine && myTeam?.status === "approved" && (
                        <span className={`${styles.state} ${styles.stateMine}`}>
                          Ваша команда
                        </span>
                      )}
                      {mine && myTeam?.status === "pending" && (
                        <span className={`${styles.state} ${styles.stateWait}`}>
                          Заявка рассматривается
                        </span>
                      )}
                      {!mine && recruitmentClosed && (
                        <span
                          className={`${styles.state} ${styles.stateMuted}`}
                        >
                          Набор закрыт
                        </span>
                      )}
                      {!mine && !recruitmentClosed && full && (
                        <span
                          className={`${styles.state} ${styles.stateMuted}`}
                        >
                          Состав полон
                        </span>
                      )}
                      {!mine && !recruitmentClosed && !full && (
                        <span className={`${styles.state} ${styles.stateOpen}`}>
                          Открыт набор
                        </span>
                      )}
                    </div>
                    <p className={styles.teamMeta}>
                      Капитан:{" "}
                      <span title={t.captainName}>{t.captainName}</span>
                      {isCaptain && pending > 0
                        ? ` · ${pending} ${pluralRequests(pending)} — обработайте в управлении`
                        : ""}
                    </p>
                    {maxSize && (
                      <div className={styles.capacity}>
                        <span className={styles.capacityText}>
                          <span className="tnum">{approved}</span>
                          <span className={styles.capacityOf}> из </span>
                          <span className="tnum">{maxSize}</span>
                        </span>
                        {/* Полоса заполнения — функциональный индикатор:
                            без анимации, сохраняется при reduced-motion. */}
                        <span
                          className={styles.capacityBar}
                          role="img"
                          aria-label={`Заполнено ${approved} из ${maxSize} мест`}
                        >
                          <span
                            className={styles.capacityFill}
                            style={{ width: `${percent}%` }}
                          />
                        </span>
                      </div>
                    )}
                  </div>

                  <div className={styles.teamActions}>
                    {mine && myTeam?.status === "approved" && isCaptain && (
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnSecondary}`}
                        onClick={() => setManageOpen(true)}
                      >
                        Управлять
                        {pending > 0 && (
                          <span className={styles.requestBadge}>
                            <span className="tnum">{pending}</span>
                          </span>
                        )}
                      </button>
                    )}
                    {mine && myTeam?.status === "approved" && !isCaptain && (
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnGhost}`}
                        onClick={() => setLeaveConfirm(true)}
                        disabled={busy !== null}
                        title="Вы выйдете из команды, запись на мероприятие отменится"
                      >
                        {busy === `leave:${t.id}`
                          ? "Выходим…"
                          : "Покинуть команду"}
                      </button>
                    )}
                    {mine && myTeam?.status === "pending" && (
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnGhost}`}
                        onClick={() => leaveTeam(t)}
                        disabled={busy !== null}
                      >
                        Отозвать заявку
                      </button>
                    )}
                    {/* Единственная точка вступления (REGISTRATION-LOGIC
                        §3): селект в рельсе убран — только отсюда. */}
                    {!mine && !full && !recruitmentClosed && (
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnSecondary}`}
                        onClick={() => joinTeam(t)}
                        disabled={!myId || Boolean(myTeam) || busy !== null}
                        title={joinTitle}
                      >
                        {busy === `join:${t.id}` ? "Отправляем…" : "Вступить"}
                      </button>
                    )}
                  </div>
                </div>

                {/* Ростер-чипы: капитан — identity-tint (не amber: amber в
                    системе = warning/платёжеспособность). */}
                {roster.length > 0 && (
                  <div className={styles.roster}>
                    {chips.map((m) => (
                      <span
                        key={m.id}
                        className={`${styles.memberTag} ${m.isCaptain ? styles.memberCaptain : ""}`}
                      >
                        <span
                          className={styles.memberTagName}
                          title={m.userName}
                        >
                          {m.userName}
                        </span>
                        {m.isCaptain && (
                          <span className={styles.tagRole}>капитан</span>
                        )}
                      </span>
                    ))}
                    {chipsHidden > 0 && (
                      <button
                        type="button"
                        className={styles.rosterMore}
                        onClick={() =>
                          setRosterExpanded((prev) => ({
                            ...prev,
                            [t.id]: true,
                          }))
                        }
                      >
                        +<span className="tnum">{chipsHidden}</span> ещё
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* «Показать все» — под списком, не внутри карточки (§6 DESIGN). */}
      {hiddenCount > 0 && (
        <button
          type="button"
          className={styles.showAll}
          onClick={() => setExpanded(true)}
        >
          Показать все <span className="tnum">{teams.length}</span>{" "}
          {pluralTeams(teams.length)}
        </button>
      )}

      <CreateTeamModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        eventId={eventId}
        rosterNote={rosterNote}
        notify={notify}
        onCreated={onTeamsChanged}
      />
      <ManageTeamModal
        isOpen={manageOpen}
        onClose={() => setManageOpen(false)}
        team={myTeamFull}
        maxSize={maxSize}
        notify={notify}
        onChanged={onTeamsChanged}
        onDisbanded={onTeamsChanged}
      />
      {/* Тот же confirm, что и в рельсе (REGISTRATION-LOGIC §4.3): выход
          из команды = отмена записи — подтверждаем и называем потерю. */}
      {leaveConfirm && (
        <ConfirmDialog
          isOpen
          destructive
          title="Отменить запись и выйти из команды?"
          message={`Вы выйдете из команды «${myTeam?.name ?? ""}». Ваша запись на мероприятие отменится, место в команде освободится для других игроков.`}
          confirmText="Выйти и отменить запись"
          cancelText="Остаться"
          isLoading={busy !== null}
          onConfirm={() => myTeam && leaveTeam(myTeam)}
          onCancel={() => setLeaveConfirm(false)}
        />
      )}
    </section>
  );
};

export default TeamPanel;
