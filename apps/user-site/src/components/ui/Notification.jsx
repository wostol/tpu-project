import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./Notification.module.css";

/**
 * F-023 / B-010: общий toast-компонент (один источник вместо локальных копий).
 *
 * F39 (P2, дизайн-аудит): раньше ВСЕ тосты жили 3 секунды с role="status" —
 * ошибку с текстом диагностики нельзя было прочитать. Теперь:
 *   - error  → role="alert", живёт 8 секунд (или закрыт руками);
 *   - success/info → role="status", 4,5 секунды;
 *   - у тоста может быть КНОПКА ДЕЙСТВИЯ (action) — undo удаления строки
 *     корзины (F9: одна политика удаления + отменяемый тост).
 *
 * API:
 *   addNotification("Добавлено", "Футболка · M", {
 *     link: { to: "/cart", label: "перейти в корзину" },
 *   });
 *   addNotification("Удалено", "Бутылка", {
 *     variant: "info",
 *     duration: 7000,
 *     action: { label: "Вернуть", onClick: restoreRow },
 *   });
 */

const SUCCESS_HIDE_MS = 4500;
const ERROR_HIDE_MS = 8000;
const EXIT_MS = 300;

export function useNotifications() {
  const [notifications, setNotifications] = useState([]);
  const idRef = useRef(0);

  const removeNotification = useCallback((id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const addNotification = useCallback(
    (
      title,
      message,
      { variant = "success", link = null, action = null, duration = null } = {},
    ) => {
      const id = ++idRef.current;
      setNotifications((prev) => [
        ...prev,
        { id, title, message, variant, link, action, duration },
      ]);
      return id;
    },
    [],
  );

  return { notifications, addNotification, removeNotification };
}

const CheckIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polyline points="20 6 9 17 4 12"></polyline>
  </svg>
);

const ErrorIcon = () => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <line x1="12" y1="2" x2="12" y2="15"></line>
    <line x1="12" y1="19" x2="12.01" y2="19"></line>
  </svg>
);

export const Notification = ({ notification, onClose }) => {
  const [exiting, setExiting] = useState(false);

  const isError = notification.variant === "error";

  const dismiss = useCallback(() => {
    setExiting(true);
    setTimeout(() => onClose(notification.id), EXIT_MS);
  }, [notification.id, onClose]);

  /* Автоскрытие: ошибки живут дольше, успех — короче; тост с действием
   * (undo) живёт по своему duration (7 с), иначе его не успеть нажать. */
  useEffect(() => {
    const autoMs =
      notification.duration ?? (isError ? ERROR_HIDE_MS : SUCCESS_HIDE_MS);
    const timer = setTimeout(dismiss, autoMs);
    return () => clearTimeout(timer);
  }, [dismiss, isError, notification.duration]);

  return (
    <div
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      className={[
        styles.notification,
        isError ? styles.notificationError : "",
        exiting ? styles.notificationExiting : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className={styles.notificationIcon}>
        {isError ? <ErrorIcon /> : <CheckIcon />}
      </div>
      <div className={styles.notificationContent}>
        <div className={styles.notificationTitle}>{notification.title}</div>
        <div className={styles.notificationMessage}>
          {notification.message}
          {notification.link && (
            <Link
              to={notification.link.to}
              className={styles.notificationLink}
              onClick={dismiss}
            >
              {notification.link.label}
            </Link>
          )}
        </div>
      </div>
      {notification.action && (
        <button
          type="button"
          className={styles.notificationAction}
          onClick={() => {
            notification.action.onClick?.();
            dismiss();
          }}
        >
          {notification.action.label}
        </button>
      )}
      <button
        type="button"
        className={styles.notificationClose}
        onClick={dismiss}
        aria-label="Закрыть уведомление"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
      <div
        className={styles.notificationProgress}
        style={{
          "--toast-duration": `${
            (notification.duration ??
              (isError ? ERROR_HIDE_MS : SUCCESS_HIDE_MS)) / 1000
          }s`,
        }}
      ></div>
    </div>
  );
};

export const ToastContainer = ({ notifications, onClose }) => (
  <div className={styles.notificationContainer}>
    {notifications.map((notification) => (
      <Notification
        key={notification.id}
        notification={notification}
        onClose={onClose}
      />
    ))}
  </div>
);

export default Notification;
