import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import styles from "./Notification.module.css";

/**
 * F-023 / B-010 (фазы 0 и 6): общий toast-компонент.
 * Раньше копия <Notification/> жила и в ShopPage.jsx, и в CartPage.jsx
 * (вместе с CSS в двух module.css). Теперь один источник.
 *
 * API:
 *   const { notifications, addNotification, removeNotification } =
 *     useNotifications();
 *   addNotification("Заголовок", "Текст", { variant: "error" });
 *   addNotification("Добавлено", "Футболка, чёрная", {
 *     link: { to: "/cart", label: "перейти в корзину" }, // кнопка-ссылка
 *   });
 *
 * В разметке: <ToastContainer notifications={notifications}
 *   onClose={removeNotification} />
 */

const AUTO_HIDE_MS = 3000;
const EXIT_MS = 300;

export function useNotifications() {
  const [notifications, setNotifications] = useState([]);
  const idRef = useRef(0);

  const removeNotification = useCallback((id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const addNotification = useCallback(
    (title, message, { variant = "success", link = null } = {}) => {
      const id = ++idRef.current;
      setNotifications((prev) => [
        ...prev,
        { id, title, message, variant, link },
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

  const dismiss = useCallback(() => {
    setExiting(true);
    setTimeout(() => onClose(notification.id), EXIT_MS);
  }, [notification.id, onClose]);

  // Автоскрытие. Таймер снимается при размонтировании (race: тост уже
  // закрыт руками и выехал — таймер не должен дёргать onClose повторно).
  useEffect(() => {
    const timer = setTimeout(dismiss, AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, [dismiss]);

  const isError = notification.variant === "error";

  return (
    <div
      role="status"
      aria-live="polite"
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
      <div className={styles.notificationProgress}></div>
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
