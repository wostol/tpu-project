import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./SettingsTab.module.css";
import ExitButton from "../../components/ui/ExitButton";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import { useProfileData } from "../ProfileDataContext";
import { apiRequest } from "../../auth/apiClient";
import { Lock, Bell, Mail, ArrowUpRight, Info, Check } from "./icons";
import { formatDateRu } from "../../lib/format";

const STORAGE_KEY = "sportclub-notifications";

// По умолчанию: email включён, push выключен
const DEFAULTS = { email: true, push: false };

const loadPrefs = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
  } catch {
    return { ...DEFAULTS };
  }
};

const TPU_LK_URL = "https://lk.tpu.ru/";

/* F20: роль — из данных (Role: USER | ADMIN | PF), а не хардкод
 * «Учащийся» + «Синхронизировано с ТПУ». */
const ROLE_LABELS = {
  USER: "Студент ТПУ",
  ADMIN: "Администратор клуба",
  PF: "Преподаватель физ-ры",
};

/* Источник согласия (pdConsent.source на бэкенде). */
const CONSENT_SOURCES = {
  banner: "плашка при первом входе",
  sso_first_login: "первый вход через ТПУ",
  settings: "из настроек профиля",
};

/*
 * Переключатель в стиле бренда: role=switch + aria-checked, управляется
 * с клавиатуры (button по умолчанию реагирует на Enter/Space). disabled —
 * только когда канал реально недоступен (push запрещён браузером).
 */
const ToggleRow = ({ id, title, description, checked, disabled, onChange }) => (
  <div className={styles.toggleRow}>
    <div className={styles.toggleInfo}>
      <h4 className={styles.toggleTitle} id={id}>
        {title}
      </h4>
      <p className={styles.toggleDesc}>{description}</p>
    </div>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={id}
      disabled={disabled}
      className={`${styles.switchTrack} ${
        checked ? styles.switchOn : ""
      } ${disabled ? styles.switchDisabled : ""}`}
      onClick={() => !disabled && onChange(!checked)}
    >
      <span className={styles.switchKnob} aria-hidden="true" />
      <span className={styles.switchState} aria-hidden="true">
        {checked ? "Вкл" : "Выкл"}
      </span>
    </button>
  </div>
);

/*
 * Вкладка «Настройки» (UX-спека, раздел 6): аккаунт (read-mostly),
 * согласие на обработку ПДн (реальный факт из /profile/me + PUT
 * /profile/pd-consent), уведомления, сессия, опасная зона.
 *
 * F4 (P1): настройки уведомлений хранятся локально в браузере — теперь
 * об этом сказано ЧЕСТНО (раньше текст обещал мгновенное применение,
 * а серверного эндпоинта нет; таблица «что нужен бэкенд» UX-спеки).
 *
 * F5 (P2): превью уведомлений — из ПОСЛЕДНЕГО РЕАЛЬНОГО уведомления
 * (GET /notifications?limit=1), а не выдуманные «+120» и «Заказ №148».
 *
 * F20 (P2): нет хардкода «Роль: Учащийся» / «Синхронизировано с ТПУ» —
 * роль из данных, факт согласия — из pdConsent.
 */
const SettingsTab = () => {
  const {
    user,
    profile,
    userFullName,
    userGroup,
    userFaculty,
    logout,
    refreshProfile,
  } = useProfileData();
  const [prefs, setPrefs] = useState(loadPrefs);
  const [pushState, setPushState] = useState("default"); // default | granted | denied | unsupported
  const [logoutDialog, setLogoutDialog] = useState(false);

  /* Согласие ПДн: факт из профиля; принятие — PUT /profile/pd-consent. */
  const consent = profile?.pdConsent ?? user?.pdConsent ?? null;
  const [consentBusy, setConsentBusy] = useState(false);
  const [consentError, setConsentError] = useState(null);

  const acceptConsent = async () => {
    setConsentBusy(true);
    setConsentError(null);
    try {
      await apiRequest("/profile/pd-consent", {
        method: "PUT",
        body: JSON.stringify({ source: "settings" }),
      });
      await refreshProfile();
    } catch (e) {
      setConsentError(e?.message || "Не удалось зафиксировать согласие");
    } finally {
      setConsentBusy(false);
    }
  };

  /* Последнее реальное уведомление — превью каналов (F5). */
  const [lastNotification, setLastNotification] = useState(null);

  useEffect(() => {
    let alive = true;
    apiRequest("/notifications?limit=1")
      .then((data) => {
        if (!alive) return;
        setLastNotification(Array.isArray(data) ? (data[0] ?? null) : null);
      })
      .catch(() => alive && setLastNotification(null));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setPushState(Notification.permission);
    } else {
      setPushState("unsupported");
    }
  }, []);

  const updatePrefs = (next) => {
    setPrefs(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* приватный режим — просто не сохраняем */
    }
  };

  const handleEmail = (on) => updatePrefs({ ...prefs, email: on });

  const handlePush = (on) => {
    if (!on) {
      updatePrefs({ ...prefs, push: false });
      return;
    }
    if (!("Notification" in window)) {
      setPushState("unsupported");
      updatePrefs({ ...prefs, push: false });
      return;
    }
    if (Notification.permission === "granted") {
      setPushState("granted");
      updatePrefs({ ...prefs, push: true });
      return;
    }
    Notification.requestPermission()
      .then((permission) => {
        setPushState(permission);
        updatePrefs({
          ...prefs,
          push: permission === "granted",
        });
      })
      .catch(() => {
        setPushState("denied");
        updatePrefs({ ...prefs, push: false });
      });
  };

  const roleLabel = ROLE_LABELS[user?.role] || "Участник программы";
  const consentSourceText = consent
    ? CONSENT_SOURCES[consent.source] || consent.source
    : null;

  const pushDisabled = pushState === "denied" || pushState === "unsupported";

  return (
    <div className={styles.settingsTab}>
      {/* ----- СОГЛАСИЕ НА ОБРАБОТКУ ПДн (спека 6.2) ----- */}
      <section
        className={styles.settingsSection}
        aria-label="Согласие на обработку персональных данных"
      >
        <div className={styles.settingsSectionHead}>
          <h2 className={styles.settingsSectionTitle}>
            Согласие на обработку ПДн
          </h2>
          <p className={styles.settingsSectionHint}>
            Факт обработки персональных данных фиксируется при первом входе
            (152-ФЗ): дата, версия текста и источник.
          </p>
        </div>

        <div className={styles.consentPanel}>
          {consent ? (
            <>
              <div className={styles.consentStatus}>
                <span className={styles.consentStatusIcon}>
                  <Check size={13} />
                </span>
                <div>
                  <p className={styles.consentStatusTitle}>
                    Согласие получено {formatDateRu(consent.at)}
                  </p>
                  <p className={styles.consentStatusMeta}>
                    версия «{consent.version}» · источник: {consentSourceText}
                  </p>
                </div>
              </div>
              <div className={styles.consentActions}>
                <Link to="/consent" className={styles.consentLink}>
                  Ознакомиться с текстом
                  <ArrowUpRight size={13} />
                </Link>
                <p className={styles.consentNote}>
                  <Info size={13} />
                  Отзыв согласия — по заявлению через спортклуб; кнопки
                  «отозвать здесь» нет, потому что её действия не существует.
                </p>
              </div>
            </>
          ) : (
            <>
              <p className={styles.consentStatusTitle}>
                Согласие ещё не зафиксировано
              </p>
              <div className={styles.consentActions}>
                <Link to="/consent" className={styles.consentLink}>
                  Ознакомиться с текстом
                  <ArrowUpRight size={13} />
                </Link>
                <button
                  type="button"
                  className={styles.consentAcceptBtn}
                  onClick={acceptConsent}
                  disabled={consentBusy}
                >
                  {consentBusy ? "Фиксируем…" : "Принять"}
                </button>
              </div>
              {consentError && (
                <p className={styles.consentError} role="alert">
                  {consentError}
                </p>
              )}
            </>
          )}
        </div>
      </section>

      {/* ----- УВЕДОМЛЕНИЯ ----- */}
      <section
        className={styles.settingsSection}
        aria-label="Настройки уведомлений"
      >
        <div className={styles.settingsSectionHead}>
          <h2 className={styles.settingsSectionTitle}>Уведомления</h2>
          <p className={styles.settingsSectionHint}>
            Выберите, как сообщать о начислении баллов, новых событиях и
            изменении статуса заказов.
          </p>
        </div>

        <ToggleRow
          id="notif-email"
          title="Email-уведомления"
          description="Письма на адрес студенческой почты ТПУ: подтверждение записи, начисление баллов, статусы заказов."
          checked={prefs.email}
          onChange={handleEmail}
        />

        <ToggleRow
          id="notif-push"
          title="Push-уведомления"
          description="Всплывающие напоминания о событии за день до начала и смене статуса заказа."
          checked={prefs.push}
          disabled={pushDisabled}
          onChange={handlePush}
        />

        {pushState === "denied" && (
          <div className={styles.inlineHint}>
            <Info size={13} />
            Браузер запретил push-уведомления. Разрешите их в настройках сайта
            (значок замка в адресной строке), чтобы включить push.
          </div>
        )}
        {pushState === "unsupported" && (
          <div className={`${styles.inlineHint} ${styles.inlineHintSteel}`}>
            <Info size={13} />
            Ваш браузер не поддерживает push-уведомления. Используйте
            email-канал — он работает всегда.
          </div>
        )}

        {/* F4: честная метка локального хранения — серверной синхронизации
            настроек пока нет (см. таблицу «что нужен бэкенд» UX-спеки). */}
        <div className={`${styles.inlineHint} ${styles.inlineHintSteel}`}>
          <Info size={13} />
          Настройки каналов сохраняются локально в этом браузере — на других
          устройствах их нужно включить отдельно. Список самих уведомлений
          (колокольчик в шапке) хранится на сервере.
        </div>

        {/* F5: превью — последнее РЕАЛЬНОЕ уведомление, а не выдуманные
            «+120 баллов» и «Заказ №148». Нет уведомлений — нет превью. */}
        {lastNotification && (
          <div className={styles.notifPreview} aria-hidden="true">
            <div
              className={`${styles.notifPreviewCard} ${
                prefs.email ? "" : styles.notifPreviewDim
              }`}
            >
              {!prefs.email && (
                <span className={styles.notifPreviewOff}>Выкл</span>
              )}
              <div className={styles.notifPreviewHeader}>
                <span className={styles.notifPreviewHeaderIcon}>
                  <Mail size={14} />
                </span>
                Email
              </div>
              <div className={styles.notifPreviewTitle}>
                {lastNotification.title}
              </div>
              <div className={styles.notifPreviewBody}>
                {lastNotification.message ||
                  "Так будет выглядеть письмо о событии."}
              </div>
            </div>

            <div
              className={`${styles.notifPreviewCard} ${
                prefs.push ? "" : styles.notifPreviewDim
              }`}
            >
              {!prefs.push && (
                <span className={styles.notifPreviewOff}>
                  {pushDisabled ? "Недоступно" : "Выкл"}
                </span>
              )}
              <div className={styles.notifPreviewHeader}>
                <span className={styles.notifPreviewHeaderIcon}>
                  <Bell size={14} />
                </span>
                Push
              </div>
              <div className={styles.notifPreviewTitle}>
                {lastNotification.title}
              </div>
              <div className={styles.notifPreviewBody}>
                {lastNotification.message ||
                  "Так будет выглядеть push-уведомление."}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* ----- ДАННЫЕ ПРОФИЛЯ ТПУ ----- */}
      <section
        className={styles.settingsSection}
        aria-label="Данные профиля ТПУ"
      >
        <div className={styles.settingsSectionHead}>
          <h2 className={styles.settingsSectionTitle}>Данные профиля</h2>
          <p className={styles.settingsSectionHint}>
            Поля приходят из аккаунта университета при входе через ТПУ и здесь
            только читаются.
          </p>
        </div>

        <div className={styles.tpuPanel}>
          <div className={styles.tpuPanelHead}>
            <span className={styles.tpuPanelHeadLeft}>
              <span className={styles.tpuReadOnlyGlyph}>
                <Lock size={14} />
              </span>
              Только чтение · вход через ТПУ
            </span>
            <a
              href={TPU_LK_URL}
              target="_blank"
              rel="noreferrer noopener"
              className={styles.tpuLink}
            >
              Личный кабинет ТПУ
              <ArrowUpRight size={13} />
            </a>
          </div>

          <dl className={styles.tpuRows}>
            <div className={styles.tpuRow}>
              <dt className={styles.tpuRowLabel}>ФИО</dt>
              <dd className={styles.tpuRowValue}>{userFullName}</dd>
            </div>
            <div className={styles.tpuRow}>
              <dt className={styles.tpuRowLabel}>Email</dt>
              <dd className={styles.tpuRowValue}>{user?.email || "—"}</dd>
            </div>
            <div className={styles.tpuRow}>
              <dt className={styles.tpuRowLabel}>Учебная группа</dt>
              <dd className={styles.tpuRowValue}>
                <span className={styles.tpuChip}>{userGroup}</span>
              </dd>
            </div>
            <div className={styles.tpuRow}>
              <dt className={styles.tpuRowLabel}>Институт</dt>
              <dd className={styles.tpuRowValue}>
                <span className={styles.tpuChip}>{userFaculty}</span>
              </dd>
            </div>
            <div className={styles.tpuRow}>
              <dt className={styles.tpuRowLabel}>Роль в программе</dt>
              <dd className={styles.tpuRowValue}>{roleLabel}</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* ----- СЕССИЯ ----- */}
      <section className={styles.settingsSection} aria-label="Сессия">
        <div className={styles.settingsSectionHead}>
          <h2 className={styles.settingsSectionTitle}>Сессия</h2>
          <p className={styles.settingsSectionHint}>
            Выход завершает сессию на этом устройстве.
          </p>
        </div>

        <div className={styles.logoutRow}>
          <div className={styles.logoutInfo}>
            <h4 className={styles.logoutTitle}>Выйти из аккаунта</h4>
            <p className={styles.logoutDesc}>
              Сессия завершится на этом устройстве. Начисленные баллы и уровень
              остаются на месте, корзина и избранные события сохраняются.
            </p>
            <p className={styles.logoutNote}>
              <Info size={13} />
              «Выйти на всех устройствах» появится, когда бэкенд начнёт хранить
              список активных сессий (сейчас — только текущая).
            </p>
          </div>
          <ExitButton onLogout={() => setLogoutDialog(true)} />
        </div>
      </section>

      {/* ----- ОПАСНАЯ ЗОНА (спека 6.5) ----- */}
      <section
        className={`${styles.settingsSection} ${styles.dangerZone}`}
        aria-label="Опасная зона"
      >
        <div className={styles.settingsSectionHead}>
          <h2 className={styles.settingsSectionTitle}>Удаление аккаунта</h2>
        </div>
        <div className={styles.dangerBody}>
          <p className={styles.dangerText}>
            Удаление аккаунта недоступно из личного кабинета: история баллов,
            заказов и участий — факты аудита программы и сохраняется.
            Персональные данные обрабатываются по 152-ФЗ — для отзыва согласия и
            удаления данных обратитесь в спортклуб.
          </p>
        </div>
      </section>

      <ConfirmDialog
        isOpen={logoutDialog}
        title="Выход из аккаунта"
        message="Вы уверены, что хотите выйти? Начисленные баллы и уровень остаются на месте."
        onConfirm={() => {
          setLogoutDialog(false);
          logout?.();
        }}
        onCancel={() => setLogoutDialog(false)}
        confirmText="Выйти"
        cancelText="Отмена"
      />
    </div>
  );
};

export default SettingsTab;
