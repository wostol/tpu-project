import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import useEventStore from "./eventStore";
import teamsStore, { useTeams } from "./teamsStore";
import { useIsAuthenticated } from "../auth/authStore";
import { friendlyError } from "../lib/apiErrors";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import "./EventDetail.css";

/**
 * RegistrationCard — sticky-рельса страницы мероприятия.
 *
 * Единственная машина состояний кнопки регистрации — deriveRegState()
 * ниже; человекочитаемая спецификация (матрица состояний, действия,
 * бизнес-процесс отписки) — REGISTRATION-LOGIC.md в корне репозитория.
 *
 * Принципы:
 *   • рельса — единственное место решения «как я участвую», но выбор
 *     КОНКРЕТНОЙ команды происходит только в секции #teams (карточка
 *     команды → «Вступить»): один путь вступления, без дубля-селекта;
 *   • одна залитая navy-кнопка на поверхность (DESIGN v3 §6.3),
 *     destructive — ghost вне диалога и solid D3 только в confirm (§2.7);
 *   • отписка члена команды = выход из команды (leaveTeam отменяет
 *     регистрацию на сервере одним вызовом) — «Отменить запись» и
 *     «Покинуть команду» больше не два разных действия, а одно.
 */

/* ── Плюрализация ─────────────────────────────────────────────────── */

const pluralSpots = (n) => {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m100 >= 11 && m100 <= 14) return "мест";
  if (m10 === 1) return "место";
  if (m10 >= 2 && m10 <= 4) return "места";
  return "мест";
};

const formatDeadlineLong = (dateString) => {
  if (!dateString) return "";
  return new Date(dateString).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
  });
};

const formatDateFull = (dateString) => {
  if (!dateString) return "";
  return new Date(dateString).toLocaleDateString("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

/* ── Машина состояний (спецификация — REGISTRATION-LOGIC.md §2) ────── */
/**
 * Порядок приоритета важен: «заявка pending» и «член команды» точнее,
 * чем просто «записан»; attended фиксирует факт и закрывает действия.
 *
 * @returns {{key: "past"|"attended"|"pending_team"|"captain"|"team_member"
 *            |"fan"|"solo"|"individual"|"closed"|"open", isRegistered?: boolean}}
 */
export const deriveRegState = ({
  isPastEvent,
  attended,
  myTeam,
  isRegistered,
  regRole,
  registrationClosed,
  allowTeams,
}) => {
  if (isPastEvent) return { key: "past" };
  if (attended) return { key: "attended" };
  if (myTeam && myTeam.status === "pending")
    return { key: "pending_team", isRegistered };
  if (myTeam && myTeam.status === "approved")
    return myTeam.isCaptain ? { key: "captain" } : { key: "team_member" };
  if (isRegistered) {
    if (regRole === "fan") return { key: "fan" };
    return allowTeams ? { key: "solo" } : { key: "individual" };
  }
  if (registrationClosed) return { key: "closed" };
  return { key: "open" };
};

/* ── Иконки ───────────────────────────────────────────────────────── */

const CalendarIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    aria-hidden="true"
  >
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </svg>
);

const CheckCircleIcon = () => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
  </svg>
);

const ClockIcon = () => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
  </svg>
);

const MutedIcon = () => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
  </svg>
);

/* ── Компонент ────────────────────────────────────────────────────── */

const RegistrationCard = ({
  event,
  isAuthenticated,
  isPastEvent,
  registrationClosed,
  notify,
  onBridge,
}) => {
  const navigate = useNavigate();
  const teams = useTeams();
  const [role, setRole] = useState("participant");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  // Confirm-диалог отписки: «unregister» (своя регистрация) или
  // «leave_team» (член команды: выход отменяет запись на сервере).
  const [confirm, setConfirm] = useState(null);

  const cfg = event?.teamConfig;
  const allowTeams = Boolean(cfg?.allowTeams);
  const allowSolo = allowTeams; // solo — первый класс участия (§3 ТЗ)
  const maxSize = cfg?.maxSize ?? null;

  const maxParticipants = event?.maxParticipants || 0;
  const currentParticipants = event?.currentParticipants || 0;
  const spotsLeft =
    maxParticipants === 0
      ? null
      : Math.max(0, maxParticipants - currentParticipants);

  const isRegistered = Boolean(event?.isRegistered);
  const reg = event?.userRegistration ?? {};
  const regRole = reg.role;
  const attended = reg.status === "attended";
  const myTeam = event?.myTeam ?? null;

  // Свежий состав своей команды: API отдаёт в myTeam только
  // id/name/status/isCaptain — счётчик берём из списка #teams.
  const myTeamFull = useMemo(
    () => teams.find((t) => myTeam && t.id === myTeam.id) ?? null,
    [teams, myTeam],
  );

  const state = deriveRegState({
    isPastEvent,
    attended,
    myTeam,
    isRegistered,
    regRole,
    registrationClosed,
    allowTeams,
  });

  const rewardPoints =
    role === "participant"
      ? (event?.participantPoints ?? 0)
      : (event?.fanPoints ?? 0);

  // Уже записанная роль подсвечивается в сегменте после тихого рефреша.
  useEffect(() => {
    if (isRegistered && regRole) {
      setRole(regRole === "fan" ? "fan" : "participant");
    }
  }, [isRegistered, regRole]);

  // Мест для участников нет — уводим сегмент на болельщика (участие
  // всё равно заблокировано, не даём мёртвый выбор).
  useEffect(() => {
    if (spotsLeft === 0) setRole("fan");
  }, [spotsLeft]);

  /* ── Действия (карта действий — REGISTRATION-LOGIC.md §4) ────────── */

  const requireAuth = () => {
    if (isAuthenticated) return false;
    navigate("/dev-login");
    return true;
  };

  const scrollToTeams = () => {
    document
      .getElementById("teams")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /** Запись (участник-соло / болельщик). Командный путь — в #teams. */
  const handleRegister = async (nextRole) => {
    if (requireAuth()) return;
    setLoading(true);
    setError(null);
    try {
      await useEventStore.getState().registerForEvent(event.id, nextRole);
      notify(
        nextRole === "fan" ? "Вы записаны болельщиком" : "Вы записаны",
        nextRole === "fan"
          ? `Приходите поболеть — начислим +${event?.fanPoints ?? 0} баллов`
          : `Начислим +${event?.participantPoints ?? 0} баллов после отметки присутствия`,
      );
    } catch (err) {
      setError(
        friendlyError(err, "Не удалось записаться. Попробуйте ещё раз."),
      );
    } finally {
      setLoading(false);
    }
  };

  /** Отписка своей регистрации (болельщик / соло / индивидуально). */
  const handleUnregister = async () => {
    setLoading(true);
    setError(null);
    try {
      await useEventStore.getState().unsubscribeFromEvent(event.id);
      setConfirm(null);
      notify("Запись отменена", "Вы сможете записаться снова до дедлайна");
    } catch (err) {
      setError(
        friendlyError(err, "Не удалось отписаться. Попробуйте ещё раз."),
      );
    } finally {
      setLoading(false);
    }
  };

  /**
   * Отписка члена команды — ONE действие: leaveTeam. Сервер в одной
   * транзакции помечает членство left И отменяет регистрацию (D6),
   * место в команде освобождается. Отдельный «Отменить запись» здесь
   * был багом: регистрация гасилась, а членство оставалось.
   */
  const handleLeaveTeam = async () => {
    if (!myTeam) return;
    const wasPending = myTeam.status === "pending";
    setLoading(true);
    setError(null);
    try {
      await teamsStore.getState().leaveTeam(myTeam.id);
      // myTeam/isRegistered меняются на сервере — тихо обновляем событие.
      await useEventStore.getState().fetchEventById(event.id, true);
      setConfirm(null);
      notify(
        wasPending ? "Заявка отозвана" : "Запись отменена",
        wasPending
          ? "Можно подать заявку в другую команду или записаться индивидуально"
          : `Вы вышли из команды «${myTeam.name}» — место освободилось для других игроков`,
        { variant: "info", duration: 6000 },
      );
    } catch (err) {
      setError(friendlyError(err, "Не удалось выполнить действие."));
    } finally {
      setLoading(false);
    }
  };

  /* ── Форма (гость / не записан / мест нет / закрыто) ─────────────── */

  const participantFull = spotsLeft === 0;

  const perks =
    role === "participant"
      ? [
          "Активное участие в мероприятии",
          `+${rewardPoints} баллов после отметки присутствия`,
          allowTeams
            ? "Команда назначается организатором"
            : "Соревновательный зачёт",
          "Спортивная форма обязательна",
        ]
      : [
          "Посещение в качестве зрителя",
          `+${rewardPoints} баллов за поддержку`,
          "Возможность фотографировать",
          "Вход свободный",
        ];

  const renderForm = () => {
    const closed = state.key === "closed";
    const guest = !isAuthenticated;

    // Лейблы и обработчики единственной залитой кнопки (§1 ТЗ).
    let ctaLabel = "Записаться как участник";
    let ctaOnClick = () => handleRegister("participant");
    let ctaDisabled = false;
    let ctaHint = null;

    if (guest) {
      ctaLabel = "Войдите для записи";
      ctaOnClick = () => navigate("/dev-login");
    } else if (closed) {
      ctaLabel = "Регистрация закрыта";
      ctaDisabled = true;
      ctaHint = `Приём заявок завершился ${formatDeadlineLong(event.registrationDeadline)}`;
    } else if (role === "fan") {
      ctaLabel = "Приду болеть";
      ctaOnClick = () => handleRegister("fan");
    } else if (allowTeams) {
      // Командное событие: вступление — только через секцию #teams
      // (карточки команд, кнопка «Вступить»); рельса не дублирует выбор.
      ctaLabel = "Вступить в команду";
      ctaOnClick = scrollToTeams;
    }

    if (participantFull && role === "participant" && !closed) {
      ctaDisabled = true;
      ctaHint = "Мест для участников нет — попробуйте роль болельщика";
    }

    return (
      <>
        {/* Инфо-строка о размере команды (наследуется от вида спорта). */}
        {allowTeams && (
          <p className="reg-team-size">
            {cfg?.minSize && cfg?.maxSize
              ? cfg.minSize === cfg.maxSize
                ? `Команда · ${cfg.minSize} чел. в составе`
                : `Команда · состав ${cfg.minSize}–${cfg.maxSize} чел.`
              : "Командное мероприятие · состав уточняется"}
          </p>
        )}

        {/* Сегмент роли: остаток мест виден до выбора. */}
        <div className="role-seg" role="group" aria-label="Роль на мероприятии">
          <button
            type="button"
            aria-pressed={role === "participant"}
            onClick={() => setRole("participant")}
            disabled={participantFull || closed}
          >
            Участник
            <small>
              {spotsLeft === null
                ? "без лимита мест"
                : spotsLeft > 0
                  ? `осталось ${spotsLeft} ${pluralSpots(spotsLeft)}`
                  : "мест нет"}
            </small>
          </button>
          <button
            type="button"
            aria-pressed={role === "fan"}
            onClick={() => setRole("fan")}
            disabled={closed}
          >
            Болельщик
            <small>вход свободный</small>
          </button>
        </div>

        {/* Пилюля баллов — статус начисления (success-tint, §2.6), не кнопка. */}
        <p className="points-pill" aria-live="polite">
          <CheckCircleIcon />+{rewardPoints} баллов
          <span className="points-pill__who">
            {role === "participant" ? "за участие" : "болельщику"}
          </span>
        </p>

        <ul className="perks">
          {perks.map((perk) => (
            <li key={perk}>{perk}</li>
          ))}
        </ul>

        {event?.registrationDeadline && (
          <p className="deadline-row">
            <CalendarIcon />
            Регистрация до {formatDeadlineLong(event.registrationDeadline)}
          </p>
        )}

        {/* Единственная залитая кнопка поверхности: navy (§6.3). */}
        <button
          type="button"
          className="reg-cta"
          onClick={ctaOnClick}
          disabled={ctaDisabled || loading}
        >
          {loading ? "Записываем…" : ctaLabel}
        </button>

        {/* Альтернатива командного события: соло-запись здесь и сейчас.
            Радио-карточки и select команды убраны — выбор команды живёт
            в #teams, у рельсы одна альтернатива одним нажатием. */}
        {allowTeams && role === "participant" && !closed && !guest && (
          <div className="reg-alt">
            <button
              type="button"
              className="act act--secondary"
              onClick={() => handleRegister("participant")}
              disabled={participantFull || loading}
            >
              {loading ? "Записываем…" : "Записаться индивидуально"}
            </button>
            {!participantFull && (
              <p className="reg-alt__hint">
                Организатор распределит вас в команду из одиночных игроков
              </p>
            )}
          </div>
        )}

        {/* Создать свою — мост к модалке секции #teams. */}
        {allowTeams && role === "participant" && !closed && !guest && (
          <button
            type="button"
            className="reg-alt__link link-btn"
            onClick={() => onBridge?.({ type: "create" })}
          >
            или создайте свою команду
          </button>
        )}

        {ctaHint && !error && <p className="reg-hint">{ctaHint}</p>}
        {closed && (
          <p className="reg-note">
            Создание команд и вступление тоже закрыты в дедлайн.
          </p>
        )}
        {event?.registrationDeadline && !closed && (
          <p className="reg-note">
            Отписаться можно в любой момент до{" "}
            {formatDeadlineLong(event.registrationDeadline)}
          </p>
        )}

        {error && (
          <div className="reg-message reg-message--err" role="alert">
            {error}
          </div>
        )}
      </>
    );
  };

  /* ── Статус-панели (записан / заявка / команда) ──────────────────── */

  const renderAttended = () => (
    <div className="reg-state">
      <span className="reg-state__icon reg-state__icon--ok">
        <CheckCircleIcon />
      </span>
      <h3>Посещение подтверждено</h3>
      <p className="points-pill points-pill--flat">
        <CheckCircleIcon />+
        {(regRole === "fan" ? event?.fanPoints : event?.participantPoints) ?? 0}{" "}
        баллов
        <span className="points-pill__who">зачислены</span>
      </p>
      <p className="reg-state__note">
        Баллы за участие уже начислены — запись больше не отменяется.
      </p>
    </div>
  );

  const renderFan = () => {
    const registeredAt = reg.registeredAt;
    return (
      <div className="reg-state">
        <span className="reg-state__icon reg-state__icon--ok">
          <CheckCircleIcon />
        </span>
        <h3>Вы болеете за участников</h3>
        <p className="reg-state__meta">
          {registeredAt ? `Запись от ${formatDateFull(registeredAt)}` : ""}
        </p>
        <p className="points-pill points-pill--flat">
          <CheckCircleIcon />+{event?.fanPoints ?? 0} баллов
          <span className="points-pill__who">за поддержку</span>
        </p>
        <p className="reg-state__note">
          Начислим после отметки присутствия на мероприятии.
        </p>
        <div className="reg-actions">
          <button
            type="button"
            className="act act--danger-ghost"
            onClick={() => setConfirm({ kind: "unregister" })}
            disabled={loading}
          >
            Отменить запись
          </button>
        </div>
      </div>
    );
  };

  const renderPendingTeam = () => (
    <div className="reg-state">
      <span className="reg-state__icon reg-state__icon--wait">
        <ClockIcon />
      </span>
      <h3>Заявка в «{myTeam.name}» на рассмотрении</h3>
      <p className="reg-state__note">
        Капитан команды рассмотрит заявку.
        {state.isRegistered
          ? " Пока она открыта, вы записаны индивидуально — команда назначится организатором."
          : " Пока она открыта, вы не записаны на мероприятие."}
      </p>
      <div className="reg-actions">
        <button
          type="button"
          className="act act--ghost"
          onClick={handleLeaveTeam}
          disabled={loading}
        >
          {loading ? "Отзываем…" : "Отозвать заявку"}
        </button>
      </div>
    </div>
  );

  const renderTeamMember = () => (
    <div className="reg-state">
      <span className="reg-state__icon reg-state__icon--ok">
        <CheckCircleIcon />
      </span>
      <h3>Ваша команда: «{myTeam.name}»</h3>
      {maxSize && myTeamFull?.approvedCount != null && (
        <p className="reg-state__meta">
          Состав: <span className="tnum">{myTeamFull.approvedCount}</span> из{" "}
          <span className="tnum">{maxSize}</span>
        </p>
      )}
      <p className="points-pill points-pill--flat">
        <CheckCircleIcon />+{event?.participantPoints ?? 0} баллов
        <span className="points-pill__who">за участие</span>
      </p>
      <p className="reg-state__note">
        Баллы начислят после отметки присутствия.
      </p>
      <div className="reg-actions">
        {/* Одно действие вместо двух: выход из команды отменяет и
            регистрацию (сервер, транзакция D6) — см. handleLeaveTeam. */}
        <button
          type="button"
          className="act act--danger-ghost"
          onClick={() => setConfirm({ kind: "leave_team" })}
          disabled={loading}
        >
          Отменить запись
        </button>
      </div>
      <button
        type="button"
        className="reg-state__anchor"
        onClick={scrollToTeams}
      >
        Смотреть составы в секции «Команды»
      </button>
    </div>
  );

  const renderCaptain = () => (
    <div className="reg-state">
      <span className="reg-state__icon reg-state__icon--ok">
        <CheckCircleIcon />
      </span>
      <h3>Вы капитан команды «{myTeam.name}»</h3>
      {maxSize && myTeamFull?.approvedCount != null && (
        <p className="reg-state__meta">
          Состав: <span className="tnum">{myTeamFull.approvedCount}</span> из{" "}
          <span className="tnum">{maxSize}</span>
        </p>
      )}
      <p className="points-pill points-pill--flat">
        <CheckCircleIcon />+{event?.participantPoints ?? 0} баллов
        <span className="points-pill__who">за участие</span>
      </p>
      <p className="reg-state__note">
        Отписка капитана — только вместе с командой: расформируйте её в
        управлении (записи участников отменятся) или передайте капитанство и
        выйдите из состава.
      </p>
      <div className="reg-actions">
        <button
          type="button"
          className="act act--secondary"
          onClick={() => onBridge?.({ type: "manage" })}
        >
          Управлять командой
        </button>
      </div>
      <button
        type="button"
        className="reg-state__anchor"
        onClick={scrollToTeams}
      >
        Смотреть составы в секции «Команды»
      </button>
    </div>
  );

  const renderSolo = () => (
    <div className="reg-state">
      <span className="reg-state__icon reg-state__icon--ok">
        <CheckCircleIcon />
      </span>
      <h3>Вы записаны индивидуально</h3>
      <p className="reg-state__meta">Команда назначается организатором</p>
      <p className="points-pill points-pill--flat">
        <CheckCircleIcon />+{event?.participantPoints ?? 0} баллов
        <span className="points-pill__who">сохраняются в любом случае</span>
      </p>
      <p className="reg-state__note">
        Вы в пуле одиночных игроков: до дедлайна можно самостоятельно вступить в
        команду — организатор соберёт остальных в сборную.
      </p>
      <div className="reg-actions">
        <button
          type="button"
          className="act act--secondary"
          onClick={scrollToTeams}
        >
          Выбрать команду
        </button>
        <button
          type="button"
          className="act act--danger-ghost"
          onClick={() => setConfirm({ kind: "unregister" })}
          disabled={loading}
        >
          Отменить запись
        </button>
      </div>
    </div>
  );

  const renderIndividual = () => {
    const registeredAt = reg.registeredAt;
    return (
      <div className="reg-state">
        <span className="reg-state__icon reg-state__icon--ok">
          <CheckCircleIcon />
        </span>
        <h3>Вы записаны как участник</h3>
        <p className="reg-state__meta">
          {registeredAt ? `Запись от ${formatDateFull(registeredAt)}` : ""}
        </p>
        <p className="points-pill points-pill--flat">
          <CheckCircleIcon />+{event?.participantPoints ?? 0} баллов
          <span className="points-pill__who">за участие</span>
        </p>
        <div className="reg-actions">
          <button
            type="button"
            className="act act--danger-ghost"
            onClick={() => setConfirm({ kind: "unregister" })}
            disabled={loading}
          >
            Отменить запись
          </button>
        </div>
      </div>
    );
  };

  const renderPast = () => {
    const roleLabel = regRole === "fan" ? "болельщик" : "участник";
    return (
      <div className="reg-state">
        <span className="reg-state__icon reg-state__icon--muted">
          <MutedIcon />
        </span>
        <h3>Мероприятие завершено</h3>
        <p className="reg-state__meta">Регистрация закрыта.</p>
        {isRegistered && (
          <p className="reg-state__note">
            Вы были записаны как <strong>{roleLabel}</strong>.
          </p>
        )}
        {attended && (
          <p className="reg-attended">
            <CheckCircleIcon />
            Посещение подтверждено — баллы начислены
          </p>
        )}
        <div className="reg-results">
          Здесь появятся результаты, фотоотчёт и ссылки на мероприятие в
          социальных сетях
        </div>
      </div>
    );
  };

  /* ── Confirm-диалоги отписки (destructive, §2.7 / §6.10) ─────────── */

  const confirmConfig = useMemo(() => {
    if (!confirm) return null;
    if (confirm.kind === "leave_team") {
      return {
        title: "Отменить запись и выйти из команды?",
        message: `Вы выйдете из команды «${myTeam?.name ?? ""}». Ваша запись на мероприятие отменится, место в команде освободится для других игроков.`,
        confirmText: "Выйти и отменить запись",
        onConfirm: handleLeaveTeam,
      };
    }
    const fanText =
      regRole === "fan"
        ? "Вы перестанете быть болельщиком этого мероприятия."
        : allowTeams
          ? "Вы покинете пул одиночных игроков — организатор не сможет распределить вас в команду."
          : "Ваше место освободится для других участников.";
    return {
      title: "Отменить запись?",
      message: `${fanText} Записаться снова можно до конца приёма заявок.`,
      confirmText: "Отменить запись",
      onConfirm: handleUnregister,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirm, myTeam?.id, regRole, allowTeams]);

  /* ── Рендер по состоянию ─────────────────────────────────────────── */

  const statusPanels = {
    attended: renderAttended,
    fan: renderFan,
    pending_team: renderPendingTeam,
    team_member: renderTeamMember,
    captain: renderCaptain,
    solo: renderSolo,
    individual: renderIndividual,
    past: renderPast,
  };

  const StatusPanel = statusPanels[state.key] ?? null;

  return (
    <div className="reg-card" id="registration-card">
      <h2 className="reg-title">Регистрация</h2>

      {StatusPanel ? <StatusPanel /> : renderForm()}

      {confirmConfig && (
        <ConfirmDialog
          isOpen
          destructive
          title={confirmConfig.title}
          message={confirmConfig.message}
          confirmText={confirmConfig.confirmText}
          cancelText="Остаться"
          isLoading={loading}
          onConfirm={confirmConfig.onConfirm}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
};

export default RegistrationCard;
