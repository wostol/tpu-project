import { useEffect, useMemo, useState } from "react";
import Modal from "../components/ui/Modal";
import teamsStore from "./teamsStore";
import { friendlyError } from "../lib/apiErrors";
import styles from "./TeamPanel.module.css";

/**
 * TeamModals — модальные сценарии команд (§4 ТЗ, §6 DESIGN v2).
 *
 * Создать команду (620):
 *   • поле названия — well, видимый label, ошибка под полем + aria-describedby;
 *   • строка «ростер 6–7» (наследуется от вида спорта);
 *   • submit navy со спиннером в полёте;
 *   • создание одновременно записывает капитана в состав (один шаг —
 *     так делает бэкенд POST /events/:id/teams).
 *
 * Управление командой (капитан):
 *   • переименовать, тумблер «открыть/закрыть набор», участники с удалением
 *     (undo-toast вместо confirm), передача капитанства (select),
 *     расформировать (confirm destructive с причиной).
 *
 * Контракт PATCH /teams/:id ({name} | {isOpen} | {captainId}) описан в
 * teamsStore.js и CHANGES.md — UI готов к появлению метода на сервере;
 * пока его нет, кнопки честно отвечают понятным тостом.
 */

const NAME_MIN = 3;
const NAME_MAX = 60;
const NAME_ALLOWED = /^[A-Za-zА-Яа-яЁё0-9\s«»"'’.\-№]+$/;

export const validateTeamName = (raw) => {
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

const isNotImplemented = (err) =>
  /HTTP 40[45]/i.test(String(err?.message ?? ""));

const NOT_IMPLEMENTED_TEXT =
  "Управление командой появится после обновления сервера.";

/* ── Спиннер в кнопке (label меняется, кнопка не меняет размер) ────── */

export const BtnSpinner = () => (
  <svg
    className={styles.btnSpinner}
    viewBox="0 0 24 24"
    width="16"
    height="16"
    fill="none"
    aria-hidden="true"
  >
    <circle
      cx="12"
      cy="12"
      r="9"
      stroke="currentColor"
      strokeWidth="3"
      opacity="0.25"
    />
    <path
      d="M21 12a9 9 0 0 0-9-9"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
    />
  </svg>
);

/* ── Создать команду ──────────────────────────────────────────────── */

export const CreateTeamModal = ({
  isOpen,
  onClose,
  eventId,
  rosterNote,
  notify,
  onCreated,
}) => {
  const [name, setName] = useState("");
  const [error, setError] = useState(null);
  const [creating, setCreating] = useState(false);

  const check = validateTeamName(name);

  // §6 DESIGN v3: validate on blur — ошибка под полем, живёт до исправления.
  const handleBlur = () => {
    if (name.trim() && !check.ok) setError(check.reason);
  };

  useEffect(() => {
    if (isOpen) {
      setName("");
      setError(null);
      setCreating(false);
    }
  }, [isOpen]);
  const errorId = "create-team-error";
  const hintId = "create-team-hint";

  const submit = async () => {
    if (!check.ok || creating) return;
    setCreating(true);
    setError(null);
    try {
      await teamsStore.getState().createTeam(eventId, check.name);
      notify(
        "Команда создана",
        `«${check.name}» — вы капитан и записаны на мероприятие`,
      );
      onCreated?.();
      onClose?.();
    } catch (err) {
      setError(friendlyError(err, "Не удалось создать команду."));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={creating ? () => {} : onClose}
      title="Создать команду"
    >
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className={styles.fieldLabel} htmlFor="new-team-name">
          Название команды
        </label>
        <input
          id="new-team-name"
          className={`${styles.wellInput} ${error ? styles.wellInputError : ""}`}
          value={name}
          onChange={(e) => {
            setName(e.target.value.slice(0, NAME_MAX));
            setError(null);
          }}
          onBlur={handleBlur}
          placeholder="Например, «Сборная ИШИТР»"
          maxLength={NAME_MAX}
          aria-describedby={`${errorId} ${hintId}`}
          aria-invalid={Boolean(error)}
          disabled={creating}
          data-autofocus
        />
        <p className={styles.fieldHint} id={hintId}>
          {rosterNote ? `${rosterNote} · ` : ""}
          капитан записывается на событие автоматически
        </p>
        {error && (
          <p className={styles.fieldError} id={errorId} role="alert">
            {error}
          </p>
        )}

        <div className={styles.formFooter}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnGhost}`}
            onClick={onClose}
            disabled={creating}
          >
            Отмена
          </button>
          <button
            type="submit"
            className={`${styles.btn} ${styles.btnPrimary}`}
            disabled={!check.ok || creating}
          >
            {creating && <BtnSpinner />}
            {creating ? "Создаём…" : "Создать команду"}
          </button>
        </div>
      </form>
    </Modal>
  );
};

/* ── Управление командой (капитан) ────────────────────────────────── */

export const ManageTeamModal = ({
  isOpen,
  onClose,
  team,
  maxSize,
  notify,
  onChanged,
  onDisbanded,
}) => {
  const [nameDraft, setNameDraft] = useState("");
  const [nameError, setNameError] = useState(null);
  const [savingName, setSavingName] = useState(false);
  const [savingOpen, setSavingOpen] = useState(false);
  const [transferId, setTransferId] = useState("");
  const [savingTransfer, setSavingTransfer] = useState(false);
  const [confirmDisband, setConfirmDisband] = useState(false);
  const [disbandReason, setDisbandReason] = useState("");
  const [disbanding, setDisbanding] = useState(false);

  useEffect(() => {
    if (isOpen && team) {
      setNameDraft(team.name ?? "");
      setNameError(null);
      setTransferId("");
      setConfirmDisband(false);
      setDisbandReason("");
    }
  }, [isOpen, team?.id]);

  const approved = useMemo(
    () => (team?.members ?? []).filter((m) => m.status === "approved"),
    [team?.members],
  );
  const pending = useMemo(
    () => (team?.members ?? []).filter((m) => m.status === "pending"),
    [team?.members],
  );

  if (!team) return null;

  const nameCheck = validateTeamName(nameDraft);
  const nameChanged = nameDraft.trim() !== team.name;
  const recruitmentOpen = team.isOpen !== false;

  const runUpdate = async (patch, { onOk, setFlag, failText }) => {
    setFlag(true);
    try {
      await teamsStore.getState().updateTeam(team.id, patch);
      onOk?.();
      onChanged?.();
    } catch (err) {
      notify(
        "Не получилось",
        isNotImplemented(err)
          ? NOT_IMPLEMENTED_TEXT
          : friendlyError(err, failText),
        { variant: "error" },
      );
    } finally {
      setFlag(false);
    }
  };

  const saveName = () => {
    if (!nameCheck.ok) return;
    return runUpdate(
      { name: nameCheck.name },
      {
        setFlag: setSavingName,
        failText: "Не удалось переименовать команду.",
        onOk: () =>
          notify(
            "Название обновлено",
            `Теперь команда называется «${nameCheck.name}»`,
          ),
      },
    );
  };

  const toggleRecruitment = () =>
    runUpdate(
      { isOpen: !recruitmentOpen },
      {
        setFlag: setSavingOpen,
        failText: "Не удалось изменить набор.",
        onOk: () =>
          notify(
            recruitmentOpen ? "Набор закрыт" : "Набор открыт",
            recruitmentOpen
              ? "Новые заявки не принимаются"
              : "Команда снова видна для записи",
            { variant: "info" },
          ),
      },
    );

  const transferCaptaincy = () => {
    if (!transferId) return;
    const target = approved.find(
      (m) => String(m.userId) === String(transferId),
    );
    return runUpdate(
      { captainId: transferId },
      {
        setFlag: setSavingTransfer,
        failText: "Не удалось передать капитанство.",
        onOk: () => {
          notify(
            "Капитанство передано",
            `${target?.userName ?? "Участник"} теперь капитан`,
          );
          onClose?.();
        },
      },
    );
  };

  const removeMember = async (member) => {
    try {
      await teamsStore
        .getState()
        .decideMember(team.id, member.userId, "reject");
      onChanged?.();
      notify("Участник удалён", member.userName, {
        variant: "info",
        duration: 8000,
        action: {
          label: "Вернуть",
          onClick: async () => {
            try {
              await teamsStore
                .getState()
                .decideMember(team.id, member.userId, "approve");
              onChanged?.();
              notify("Участник возвращён", member.userName);
            } catch (err) {
              notify("Не удалось вернуть", friendlyError(err), {
                variant: "error",
              });
            }
          },
        },
      });
    } catch (err) {
      notify("Не удалось удалить", friendlyError(err), { variant: "error" });
    }
  };

  const disband = async () => {
    setDisbanding(true);
    try {
      await teamsStore.getState().leaveTeam(team.id); // капитан = роспуск
      notify(
        "Команда расформирована",
        disbandReason.trim() ||
          "Состав распущен, записи участников на мероприятие отменены",
        { variant: "info", duration: 7000 },
      );
      onDisbanded?.();
      onClose?.();
    } catch (err) {
      notify("Не удалось расформировать", friendlyError(err), {
        variant: "error",
      });
    } finally {
      setDisbanding(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={disbanding ? () => {} : onClose}
      title={`Управление: «${team.name}»`}
    >
      <div className={styles.manage}>
        {/* Переименование */}
        <section className={styles.manageBlock}>
          <h3 className={styles.manageBlockTitle}>Название</h3>
          <div className={styles.manageRow}>
            <input
              className={`${styles.wellInput} ${nameError ? styles.wellInputError : ""}`}
              value={nameDraft}
              onChange={(e) => {
                setNameDraft(e.target.value.slice(0, NAME_MAX));
                setNameError(null);
              }}
              maxLength={NAME_MAX}
              aria-label="Название команды"
              disabled={savingName}
            />
            <button
              type="button"
              className={`${styles.btn} ${styles.btnSecondary}`}
              onClick={() => {
                if (!nameCheck.ok) {
                  setNameError(nameCheck.reason);
                  return;
                }
                saveName();
              }}
              disabled={!nameChanged || !nameCheck.ok || savingName}
            >
              {savingName && <BtnSpinner />}
              Сохранить
            </button>
          </div>
          {nameError && (
            <p className={styles.fieldError} role="alert">
              {nameError}
            </p>
          )}
        </section>

        {/* Тумблер набора */}
        <section className={styles.manageBlock}>
          <h3 className={styles.manageBlockTitle}>Набор в команду</h3>
          <label className={styles.switchRow}>
            <input
              type="checkbox"
              className={styles.switchInput}
              checked={recruitmentOpen}
              onChange={toggleRecruitment}
              disabled={savingOpen}
            />
            <span className={styles.switchTrack} aria-hidden="true">
              <span className={styles.switchThumb} />
            </span>
            <span className={styles.switchText}>
              {recruitmentOpen ? "Открыт — принимаем заявки" : "Закрыт"}
            </span>
          </label>
        </section>

        {/* Состав с удалением (undo-toast) */}
        <section className={styles.manageBlock}>
          <h3 className={styles.manageBlockTitle}>
            Состав
            <span className={styles.manageCount}>
              <span className="tnum">{approved.length}</span>
              {maxSize ? (
                <>
                  {" "}
                  из <span className="tnum">{maxSize}</span>
                </>
              ) : null}
            </span>
          </h3>
          <ul className={styles.memberList} role="list">
            {approved.map((m) => (
              <li key={m.id} className={styles.memberRow}>
                <span
                  className={`${styles.memberName} ${m.isCaptain ? styles.memberCaptain : ""}`}
                >
                  {m.userName}
                  {m.isCaptain && (
                    <span className={styles.captainTag}>капитан</span>
                  )}
                </span>
                {!m.isCaptain && (
                  <button
                    type="button"
                    className={styles.memberRemove}
                    onClick={() => removeMember(m)}
                    aria-label={`Удалить из команды: ${m.userName}`}
                  >
                    Удалить
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        {/* Заявки */}
        {pending.length > 0 && (
          <section className={styles.manageBlock}>
            <h3 className={styles.manageBlockTitle}>
              Заявки
              <span className={styles.manageCount}>
                <span className="tnum">{pending.length}</span>
              </span>
            </h3>
            <ul className={styles.memberList} role="list">
              {pending.map((m) => (
                <li key={m.id} className={styles.memberRow}>
                  <span className={styles.memberName}>{m.userName}</span>
                  <span className={styles.requestBtns}>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnSecondary}`}
                      onClick={async () => {
                        try {
                          await teamsStore
                            .getState()
                            .decideMember(team.id, m.userId, "approve");
                          onChanged?.();
                          notify(
                            "Участник одобрен",
                            `${m.userName} записан на мероприятие`,
                          );
                        } catch (err) {
                          notify("Не удалось одобрить", friendlyError(err), {
                            variant: "error",
                          });
                        }
                      }}
                    >
                      Одобрить
                    </button>
                    <button
                      type="button"
                      className={`${styles.btn} ${styles.btnGhost}`}
                      onClick={() => removeMember(m)}
                    >
                      Отклонить
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Передача капитанства */}
        {approved.length > 1 && (
          <section className={styles.manageBlock}>
            <h3 className={styles.manageBlockTitle}>Передать капитанство</h3>
            <div className={styles.manageRow}>
              <select
                className={styles.wellSelect}
                value={transferId}
                onChange={(e) => setTransferId(e.target.value)}
                aria-label="Новый капитан"
                disabled={savingTransfer}
              >
                <option value="">Выберите участника…</option>
                {approved
                  .filter((m) => !m.isCaptain)
                  .map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.userName}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className={`${styles.btn} ${styles.btnSecondary}`}
                onClick={transferCaptaincy}
                disabled={!transferId || savingTransfer}
              >
                {savingTransfer && <BtnSpinner />}
                Передать
              </button>
            </div>
          </section>
        )}

        {/* Расформировать — destructive confirm с причиной (§4 ТЗ) */}
        <section
          className={`${styles.manageBlock} ${styles.manageBlockDanger}`}
        >
          {!confirmDisband ? (
            <button
              type="button"
              className={`${styles.btn} ${styles.btnDangerGhost}`}
              onClick={() => setConfirmDisband(true)}
              disabled={disbanding}
            >
              Расформировать команду
            </button>
          ) : (
            <div
              className={styles.disbandConfirm}
              role="group"
              aria-label="Подтверждение роспуска"
            >
              <p className={styles.disbandText}>
                Команда будет удалена, записи всех участников на мероприятие —
                отменены (включая вашу, капитан). Действие необратимо.
              </p>
              <label className={styles.fieldLabel} htmlFor="disband-reason">
                Причина (для участников)
              </label>
              <textarea
                id="disband-reason"
                className={styles.wellTextarea}
                value={disbandReason}
                onChange={(e) => setDisbandReason(e.target.value.slice(0, 200))}
                rows={2}
                maxLength={200}
                placeholder="Например: не собрали состав"
                disabled={disbanding}
              />
              <div className={styles.formFooter}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnGhost}`}
                  onClick={() => setConfirmDisband(false)}
                  disabled={disbanding}
                >
                  Отмена
                </button>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.btnDanger}`}
                  onClick={disband}
                  disabled={disbanding}
                >
                  {disbanding && <BtnSpinner />}
                  {disbanding ? "Расформировываем…" : "Расформировать"}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </Modal>
  );
};
