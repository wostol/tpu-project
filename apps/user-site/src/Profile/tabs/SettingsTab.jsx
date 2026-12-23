import React, { useEffect, useState } from "react";
import styles from "./SettingsTab.module.css";
import ExitButton from "../../components/ui/ExitButton";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import { useProfileData } from "../ProfileDataContext";
import { Lock, Bell, Mail, ArrowUpRight, Info } from "./icons";
import useTabEntrance from "./useTabEntrance";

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

/*
 * Переключатель в стиле бренда: зелёный трек, навигационный кружок,
 * role=switch + aria-checked, полностью управляется с клавиатуры
 * (button по умолчанию реагирует на Enter/Space). disabled — для
 * push, когда браузер запретил или не поддерживает уведомления.
 */
const ToggleRow = ({ id, title, description, checked, disabled, onChange }) => (
  <div className={styles.toggleRow}>
    <div className={styles.toggleInfo}>
      <h3 className={styles.toggleTitle} id={id}>
        {title}
      </h3>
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
 * Вкладка «Настройки»: каналы уведомлений с живым превью, данные ТПУ
 * (только чтение) и выход из аккаунта в danger-строке.
 *
 * Данные пользователя и logout берутся из ProfileDataContext.
 */
const SettingsTab = () => {
  const entranceRef = useTabEntrance();
  const { user, userFullName, userGroup, userFaculty, logout } =
    useProfileData();
  const [prefs, setPrefs] = useState(loadPrefs);
  const [pushState, setPushState] = useState("default"); // default | granted | denied | unsupported
  const [logoutDialog, setLogoutDialog] = useState(false);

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

  const tpuRows = [
    { label: "ФИО", value: userFullName },
    { label: "Email", value: user?.email || "—" },
    { label: "Учебная группа", value: userGroup, chip: true },
    { label: "Институт", value: userFaculty, chip: true },
    { label: "Роль", value: "Учащийся" },
    { label: "Статус", value: "Синхронизировано с ТПУ" },
  ];

  const pushDisabled = pushState === "denied" || pushState === "unsupported";

  return (
    <div className={styles.settingsTab} ref={entranceRef}>
      {/* ----- УВЕДОМЛЕНИЯ ----- */}
      <section
        className={styles.settingsSection}
        aria-label="Настройки уведомлений"
      >
        <div className={styles.settingsSectionHead}>
          <h2 className={styles.settingsSectionTitle}>Уведомления</h2>
          <p className={styles.settingsSectionHint}>
            Полная история уведомлений — на вкладке «Уведомления» в личном
            кабинете. Здесь — предварительная настройка каналов для этого
            браузера.
          </p>
        </div>

        {/* Аудит профиля, P1 (честная подпись): тумблер email сейчас
            пишется в localStorage и НЕ влияет на фактическую рассылку
            клуба — подпись говорит об этом прямо, без ложных ожиданий.
            Серверные настройки каналов (поле в модели User + проверка в
            notifications.processor) — следующий шаг, P2. */}
        <ToggleRow
          id="notif-email"
          title="Email-уведомления"
          description="Письма о записях, баллах и заказах приходят на студенческую почту ТПУ. Настройка сохраняется в этом браузере и пока не влияет на рассылку клуба — она станет управлять письмами после переноса на сервер."
          checked={prefs.email}
          onChange={handleEmail}
        />

        {/* Push — подготовка браузера к будущим push-уведомлениям
            (браузерных уведомлений в приложении пока нет). */}
        <ToggleRow
          id="notif-push"
          title="Push-уведомления"
          description="Подготовка этого браузера к будущим push-уведомлениям: сейчас тумблер запрашивает у браузера разрешение и ни на что больше не влияет."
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

        {/* Живой превью: гаснет, когда канал выключен */}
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
              Начислено +120 баллов
            </div>
            <div className={styles.notifPreviewBody}>
              За победу в турнире по настольному теннису. Баланс: 1 480 баллов.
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
              Заказ №148 готов к выдаче
            </div>
            <div className={styles.notifPreviewBody}>
              Заберите в клубе «Сибирские Львы» в рабочие часы.
            </div>
          </div>
        </div>
      </section>

      {/* ----- ДАННЫЕ ПРОФИЛЯ ТПУ ----- */}
      <section
        className={styles.settingsSection}
        aria-label="Данные профиля ТПУ"
      >
        <div className={styles.settingsSectionHead}>
          <h2 className={styles.settingsSectionTitle}>Данные профиля</h2>
          <p className={styles.settingsSectionHint}>
            Данные синхронизированы с аккаунтом ТПУ и редактируются только в
            личном кабинете университета. Здесь — только чтение.
          </p>
        </div>

        <div className={styles.tpuPanel}>
          <div className={styles.tpuPanelHead}>
            <span className={styles.tpuPanelHeadLeft}>
              <span className={styles.tpuReadOnlyGlyph}>
                <Lock size={14} />
              </span>
              Только чтение · синхронизация с ТПУ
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
            {tpuRows.map((row) => (
              <div key={row.label} className={styles.tpuRow}>
                <dt className={styles.tpuRowLabel}>{row.label}</dt>
                <dd className={styles.tpuRowValue}>
                  {row.chip ? (
                    <span className={styles.tpuChips}>
                      <span className={styles.tpuChip}>{row.value}</span>
                    </span>
                  ) : (
                    row.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* ----- АККАУНТ / ВЫХОД ----- */}
      <section className={styles.settingsSection} aria-label="Аккаунт">
        <div className={styles.settingsSectionHead}>
          <h2 className={styles.settingsSectionTitle}>Аккаунт</h2>
        </div>

        <div className={styles.logoutRow}>
          <div className={styles.logoutInfo}>
            <h3 className={styles.logoutTitle}>Выйти из аккаунта</h3>
            <p className={styles.logoutDesc}>
              Сессия завершится на этом устройстве. Начисленные баллы и уровень
              остаются на месте, корзина и избранные события сохраняются.
            </p>
          </div>
          <ExitButton onLogout={() => setLogoutDialog(true)} />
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
