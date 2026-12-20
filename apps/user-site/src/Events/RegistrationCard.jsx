import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import useEventStore from "./eventStore";
import teamsStore, { useTeams } from "./teamsStore";
import { useIsAuthenticated } from "../auth/authStore";
import { friendlyError } from "../lib/apiErrors";
import "./EventDetail.css";

/**
 * RegistrationCard — sticky-рельса страницы мероприятия (§1, §5 ТЗ).
 *
 * Единственное место решения «как я участвую»: сегмент роли →
 * радио-карточки формата (команда/индивидуально) → select команды →
 * ОДНА залитая CTA (navy; зелёным остаётся только пилюля баллов —
 * DESIGN v2 §2.5 вариант A). После записи карточка сменяется
 * статус-панелью (роль, команда, баллы, действия).
 *
 * Матрица состояний (§5 ТЗ):
 *   гость/не записан, регистрация открыта  → форма + CTA navy
 *   записан solo (командное событие)       → «команда назначается» + выбор команды
 *   член команды                           → «Ваша команда …» + Покинуть/Отменить
 *   капитан                                → + «Управлять командой»
 *   болельщик                              → «Вы болеете, +N»
 *   регистрация закрыта / мест нет / прошло → причина + CTA disabled
 */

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
  const [format, setFormat] = useState("team"); // team | solo
  const [teamId, setTeamId] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const cfg = event?.teamConfig;
  const allowTeams = Boolean(cfg?.allowTeams);
  // §3 ТЗ: solo-режим — первый класс участия; флаг события allowSolo
  // (бэкенд его пока не отдаёт — по умолчанию включён для клубных).
  const allowSolo = allowTeams;

  const maxSize = cfg?.maxSize ?? null;

  // Уже записанная роль подставляется в сегмент (после тихого рефреша).
  useEffect(() => {
    if (event?.isRegistered && event.userRegistration?.role) {
      setRole(event.userRegistration.role === "fan" ? "fan" : "participant");
    }
  }, [event?.isRegistered, event?.userRegistration?.role]);

  const maxParticipants = event?.maxParticipants || 0;
  const currentParticipants = event?.currentParticipants || 0;
  const availableParticipants = Math.max(0, maxParticipants - currentParticipants);
  const spotsLeft = maxParticipants === 0 ? null : availableParticipants; // 0 = без лимита

  const myTeam = event?.myTeam ?? null;
  // Моя команда в свежем списке — прогресс «5 из 7» для статус-панели.
  const myTeamFull = useMemo(
    () => teams.find((t) => myTeam && t.id === myTeam.id) ?? null,
    [teams, myTeam],
  );

  // Команды, доступные для выбора: открыт набор, не полная, не моя.
  const joinableTeams = useMemo(
    () =>
      teams.filter((t) => {
        const approved = t.approvedCount ?? 0;
        const full = maxSize ? approved >= maxSize : false;
        return !full && !(myTeam && t.id === myTeam.id);
      }),
    [teams, maxSize, myTeam],
  );

  const rewardPoints =
    role === "participant"
      ? event?.participantPoints ?? 0
      : event?.fanPoints ?? 0;

  const isRegistered = Boolean(event?.isRegistered);
  const regRole = event.userRegistration?.role;
  const roleLabel = regRole === "fan" ? "болельщик" : "участник";

  /* ── Действия ──────────────────────────────────────────────────── */

  const requireAuth = () => {
    if (isAuthenticated) return false;
    navigate("/dev-login");
    return true;
  };

  const handleRegister = async () => {
    if (requireAuth()) return;
    setLoading(true);
    setError(null);
    try {
      // «С командой» на выбранной команде — это заявка капитану,
      // не индивидуальная запись (§4 ТЗ: вступление через команды).
      if (role === "participant" && allowTeams && format === "team") {
        if (!teamId) {
          setError("Выберите команду из списка или перейдите к индивидуальной записи.");
          return;
        }
        const team = teams.find((t) => String(t.id) === String(teamId));
        await teamsStore.getState().joinTeam(teamId);
        // Событие обновляется тихо: myTeam появится в статус-панели.
        await useEventStore.getState().fetchEventById(event.id, true);
        setTeamId("");
        notify("Заявка отправлена", `Капитан команды «${team?.name ?? ""}» рассмотрит её`);
      } else {
        await useEventStore.getState().registerForEvent(event.id, role);
        notify(
          role === "fan" ? "Вы записаны болельщиком" : "Вы записаны",
          role === "fan"
            ? `Приходите поболеть — начислим +${event?.fanPoints ?? 0} баллов`
            : `Начислим +${event?.participantPoints ?? 0} баллов после отметки присутствия`,
        );
      }
    } catch (err) {
      setError(friendlyError(err, "Не удалось записаться. Попробуйте ещё раз."));
    } finally {
      setLoading(false);
    }
  };

  const handleUnregister = async () => {
    setLoading(true);
    setError(null);
    try {
      await useEventStore.getState().unsubscribeFromEvent(event.id);
      notify("Запись отменена", "Вы сможете записаться снова до дедлайна");
    } catch (err) {
      setError(friendlyError(err, "Не удалось отписаться. Попробуйте ещё раз."));
    } finally {
      setLoading(false);
    }
  };

  const handleLeaveTeam = async () => {
    if (!myTeam) return;
    const wasPending = myTeam.status === "pending";
    setLoading(true);
    setError(null);
    try {
      await teamsStore.getState().leaveTeam(myTeam.id);
      notify(
        wasPending ? "Заявка отозвана" : "Вы покинули команду",
        wasPending
          ? "Можно подать заявку в другую команду или записаться индивидуально"
          : "Состав команды обновлён",
        { variant: "info", duration: 6000 },
      );
    } catch (err) {
      setError(friendlyError(err, "Не удалось выполнить действие."));
    } finally {
      setLoading(false);
    }
  };

  const scrollToTeams = () => {
    document
      .getElementById("teams")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  /* ── Рендер по матрице состояний ────────────────────────────────── */

  const perks =
    role === "participant"
      ? [
          "Активное участие в мероприятии",
          `+${rewardPoints} баллов после отметки присутствия`,
          allowTeams ? "Командное взаимодействие" : "Соревновательный зачёт",
          "Спортивная форма обязательна",
        ]
      : [
          "Посещение в качестве зрителя",
          `+${rewardPoints} баллов за поддержку`,
          "Возможность фотографировать",
          "Вход свободный",
        ];

  // CTA-лейбл меняется по режиму (§1 ТЗ).
  let ctaLabel = "Записаться как участник";
  let ctaDisabled = false;
  let ctaHint = null;
  if (role === "fan") {
    ctaLabel = "Приду болеть";
  } else if (allowTeams && format === "team") {
    ctaLabel = "Вступить в команду";
    if (!teamId) {
      ctaDisabled = true;
      ctaHint = "Выберите команду — или запишитесь индивидуально";
    }
  } else if (allowTeams && format === "solo") {
    ctaLabel = "Записаться индивидуально";
  }
  if (!isAuthenticated) {
    ctaLabel = "Войдите для записи";
    ctaDisabled = false;
  }
  if (spotsLeft === 0 && role === "participant") {
    ctaDisabled = true;
    ctaHint = "Мест для участников нет — попробуйте роль болельщика";
  }
  if (registrationClosed) {
    ctaDisabled = true;
    ctaHint = `Регистрация закрыта ${formatDeadlineLong(event.registrationDeadline)}`;
  }

  const renderForm = () => (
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
          disabled={spotsLeft === 0}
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
        >
          Болельщик
          <small>вход свободный</small>
        </button>
      </div>

      {/* Радио-карточки формата — только для участника командного
          события (§1 ТЗ). Native radio: клавиатура/скринридер бесплатно. */}
      {role === "participant" && allowTeams && allowSolo && (
        <fieldset className="fmt">
          <legend className="fmt__legend">Формат участия</legend>
          <div className="fmt__cards">
            <label className={`fmt-card ${format === "team" ? "fmt-card--on" : ""}`}>
              <input
                type="radio"
                name="reg-format"
                value="team"
                checked={format === "team"}
                onChange={() => setFormat("team")}
              />
              <span className="fmt-card__mark" aria-hidden="true" />
              <span className="fmt-card__body">
                <span className="fmt-card__title">С командой</span>
                <span className="fmt-card__hint">
                  Вступайте в готовую или создайте свою
                </span>
              </span>
            </label>
            <label className={`fmt-card ${format === "solo" ? "fmt-card--on" : ""}`}>
              <input
                type="radio"
                name="reg-format"
                value="solo"
                checked={format === "solo"}
                onChange={() => setFormat("solo")}
              />
              <span className="fmt-card__mark" aria-hidden="true" />
              <span className="fmt-card__body">
                <span className="fmt-card__title">Индивидуально</span>
                <span className="fmt-card__hint">
                  Организатор распределит вас в команду
                </span>
              </span>
            </label>
          </div>

          {/* «С командой» → select + ссылка на все команды + ghost
              «Создать команду» (мост к модалке секции #teams). */}
          {format === "team" && (
            <div className="fmt-team">
              <label className="fmt-team__label" htmlFor="reg-team-select">
                Команда
              </label>
              <select
                id="reg-team-select"
                className="fmt-team__select"
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
              >
                <option value="">Выберите команду…</option>
                {joinableTeams.map((t) => {
                  const free = maxSize ? maxSize - (t.approvedCount ?? 0) : null;
                  return (
                    <option key={t.id} value={t.id}>
                      {t.name}
                      {free !== null ? ` · свободно ${free}` : ""}
                    </option>
                  );
                })}
              </select>
              <div className="fmt-team__links">
                <button type="button" className="link-btn" onClick={scrollToTeams}>
                  Все команды
                </button>
                <span className="fmt-team__dot" aria-hidden="true">·</span>
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => !requireAuth() && onBridge?.({ type: "create" })}
                >
                  Создать команду
                </button>
              </div>
            </div>
          )}
        </fieldset>
      )}

      {/* Пилюля баллов — статус начисления (green-tint), не кнопка. */}
      <p className="points-pill" aria-live="polite">
        <CheckCircleIcon />
        +{rewardPoints} баллов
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

      {/* Единственная залитая кнопка поверхности: navy (§2.5, вариант A).
          Disabled — ink-3 fill + ink-10 text, не opacity (§6). */}
      <button
        type="button"
        className="reg-cta"
        onClick={handleRegister}
        disabled={ctaDisabled || loading}
      >
        {loading ? "Записываем…" : ctaLabel}
      </button>
      {ctaHint && !error && <p className="reg-hint">{ctaHint}</p>}
      {registrationClosed && (
        <p className="reg-note">
          Создание команд и вступление тоже закрыты в дедлайн.
        </p>
      )}
      {event?.registrationDeadline && !registrationClosed && (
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

  /* Статус-панель записанного пользователя (§1 ТЗ, пункты 3–8 → панель). */
  const renderStatus = () => {
    const registeredAt = event.userRegistration?.registeredAt;

    // Болельщик: никогда не привязан к команде (§3 ТЗ).
    if (regRole === "fan") {
      return (
        <div className="reg-state">
          <span className="reg-state__icon reg-state__icon--ok">
            <CheckCircleIcon />
          </span>
          <h3>Вы болеете за участников</h3>
          <p className="reg-state__meta">
            Запись от {registeredAt ? formatDateFull(registeredAt) : "—"}
          </p>
          <p className="points-pill points-pill--flat">
            <CheckCircleIcon />
            +{event?.fanPoints ?? 0} баллов
            <span className="points-pill__who">за поддержку</span>
          </p>
          <p className="reg-state__note">
            Начислим после отметки присутствия на мероприятии.
          </p>
          <div className="reg-actions">
            <button
              type="button"
              className="act act--danger-ghost"
              onClick={handleUnregister}
              disabled={loading}
            >
              {loading ? "Отменяем…" : "Отменить запись"}
            </button>
          </div>
        </div>
      );
    }

    // Заявка в команду на рассмотрении (ещё не записан).
    if (myTeam && myTeam.status === "pending") {
      return (
        <div className="reg-state">
          <span className="reg-state__icon reg-state__icon--wait">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
            </svg>
          </span>
          <h3>Заявка в «{myTeam.name}» на рассмотрении</h3>
          <p className="reg-state__note">
            Капитан команды рассмотрит заявку. Пока она открыта, вы не записаны
            на мероприятие.
          </p>
          <div className="reg-actions">
            <button
              type="button"
              className="act act--ghost"
              onClick={handleLeaveTeam}
              disabled={loading}
            >
              Отозвать заявку
            </button>
          </div>
        </div>
      );
    }

    // Член/капитан команды.
    if (myTeam && myTeam.status === "approved") {
      const approved = myTeamFull?.approvedCount ?? null;
      return (
        <div className="reg-state">
          <span className="reg-state__icon reg-state__icon--ok">
            <CheckCircleIcon />
          </span>
          <h3>
            {myTeam.isCaptain
              ? `Вы капитан команды «${myTeam.name}»`
              : `Ваша команда: «${myTeam.name}»`}
          </h3>
          {approved !== null && maxSize && (
            <p className="reg-state__meta">
              Состав: <span className="tnum">{approved}</span> из{" "}
              <span className="tnum">{maxSize}</span>
            </p>
          )}
          <p className="points-pill points-pill--flat">
            <CheckCircleIcon />
            +{event?.participantPoints ?? 0} баллов
            <span className="points-pill__who">за участие</span>
          </p>
          <p className="reg-state__note">
            Баллы начислят после отметки присутствия.
          </p>
          <div className="reg-actions">
            {myTeam.isCaptain ? (
              <button
                type="button"
                className="act act--secondary"
                onClick={() => onBridge?.({ type: "manage" })}
              >
                Управлять командой
              </button>
            ) : (
              <button
                type="button"
                className="act act--ghost"
                onClick={handleLeaveTeam}
                disabled={loading}
              >
                {loading ? "Выходим…" : "Покинуть команду"}
              </button>
            )}
            <button
              type="button"
              className="act act--danger-ghost"
              onClick={handleUnregister}
              disabled={loading}
            >
              {loading ? "Отменяем…" : "Отменить запись"}
            </button>
          </div>
          <button type="button" className="reg-state__anchor" onClick={scrollToTeams}>
            Смотреть составы в секции «Команды»
          </button>
        </div>
      );
    }

    // Solo-участник командного события: «команда назначается» (§3 ТЗ).
    if (allowTeams) {
      return (
        <div className="reg-state">
          <span className="reg-state__icon reg-state__icon--ok">
            <CheckCircleIcon />
          </span>
          <h3>Вы записаны индивидуально</h3>
          <p className="reg-state__meta">Команда назначается организатором</p>
          <p className="points-pill points-pill--flat">
            <CheckCircleIcon />
            +{event?.participantPoints ?? 0} баллов
            <span className="points-pill__who">сохраняются в любом случае</span>
          </p>
          <p className="reg-state__note">
            Вы в пуле одиночных игроков: до дедлайна можно самостоятельно
            вступить в команду — организатор соберёт остальных в сборную.
          </p>
          <div className="reg-actions">
            <button type="button" className="act act--secondary" onClick={scrollToTeams}>
              Выбрать команду
            </button>
            <button
              type="button"
              className="act act--danger-ghost"
              onClick={handleUnregister}
              disabled={loading}
            >
              {loading ? "Отменяем…" : "Отменить запись"}
            </button>
          </div>
        </div>
      );
    }

    // Индивидуальное событие.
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
          <CheckCircleIcon />
          +{event?.participantPoints ?? 0} баллов
          <span className="points-pill__who">за участие</span>
        </p>
        <div className="reg-actions">
          <button
            type="button"
            className="act act--danger-ghost"
            onClick={handleUnregister}
            disabled={loading}
          >
            {loading ? "Отменяем…" : "Отменить запись"}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="reg-card" id="registration-card">
      <h2 className="reg-title">Регистрация</h2>

      {isPastEvent ? (
        /* Прошедшее/отменённое: только итоги, никаких действий. */
        <div className="reg-state">
          <span className="reg-state__icon reg-state__icon--muted">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
            </svg>
          </span>
          <h3>Мероприятие завершено</h3>
          <p className="reg-state__meta">Регистрация закрыта.</p>
          {event?.isRegistered && (
            <p className="reg-state__note">
              Вы были записаны как <strong>{roleLabel}</strong>.
            </p>
          )}
          {event.userRegistration?.status === "attended" && (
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
      ) : isRegistered || myTeam ? (
        renderStatus()
      ) : (
        renderForm()
      )}
    </div>
  );
};

export default RegistrationCard;
