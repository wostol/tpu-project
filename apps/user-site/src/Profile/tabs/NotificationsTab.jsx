import React, { useState, useEffect, useCallback } from "react";
import { apiRequest } from "../../auth/apiClient";
import styles from "./ProfileTabs.module.css";
import { error as logError } from "../../lib/logger";

/*
 * Фаза 6 (фейки): MOCK_NOTIFICATIONS удалены. Раньше вкладка по умолчанию
 * показывала захардкоженный массив (useMock=true) с «баллами 830567489» —
 * теперь только данные пользователя из GET /api/notifications.
 *
 * Контракт API (Prisma model Notification): массив объектов
 * { id, userId, title, message, isRead, type, createdAt }.
 * unreadCount бэкенд не отдаёт — считаем на клиенте.
 */

// Человеческая дата: «5 минут назад», «2 часа назад», «Вчера», «12 мар».
const relativeTime = (iso) => {
  if (!iso) return "";
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return "";
  const diffMs = Date.now() - then;
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "Только что";
  if (minutes < 60) return `${minutes} мин. назад`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ч. назад`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Вчера";
  if (days < 7) return `${days} дн. назад`;
  return new Date(iso).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "short",
  });
};

const NotificationsTab = () => {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const recountUnread = (list) => list.filter((n) => !n.isRead).length;

  // Загрузка уведомлений — только реальный API.
  const loadNotifications = useCallback(async () => {
    try {
      setLoading(true);
      const response = await apiRequest("/notifications?limit=50");
      const list = Array.isArray(response) ? response : [];
      setNotifications(list);
      setUnreadCount(recountUnread(list));
      setError(null);
    } catch (err) {
      logError("Failed to load notifications:", err);
      setNotifications([]);
      setUnreadCount(0);
      setError(
        err?.message === "Превышено время ожидания запроса (15 c)"
          ? "Сервер не отвечает. Попробуйте обновить позже."
          : "Не удалось загрузить уведомления",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Отметка о прочтении
  const markAsRead = async (id) => {
    try {
      await apiRequest(`/notifications/${id}/read`, { method: "PUT" });
      setNotifications((prev) =>
        prev.map((notif) =>
          notif.id === id ? { ...notif, isRead: true } : notif,
        ),
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      logError("Failed to mark as read:", err);
    }
  };

  // Отметить все как прочитанные
  const markAllAsRead = async () => {
    try {
      await apiRequest("/notifications/read-all", { method: "PUT" });
      setNotifications((prev) =>
        prev.map((notif) => ({ ...notif, isRead: true })),
      );
      setUnreadCount(0);
    } catch (err) {
      logError("Failed to mark all as read:", err);
    }
  };

  // Удаление уведомления
  const deleteNotification = async (id) => {
    try {
      const deleted = notifications.find((n) => n.id === id);
      await apiRequest(`/notifications/${id}`, { method: "DELETE" });
      setNotifications((prev) => prev.filter((notif) => notif.id !== id));
      if (deleted && !deleted.isRead) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
    } catch (err) {
      logError("Failed to delete notification:", err);
    }
  };

  // Иконка для типа уведомления
  const getNotificationIcon = (type) => {
    switch (type) {
      case "event_reminder":
        return (
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M17 12h-5v5h5v-5zM16 1v2H8V1H6v2H5c-1.11 0-1.99.9-1.99 2L3 19c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-1V1h-2zm3 18H5V8h14v11z" />
          </svg>
        );
      case "event_registration":
        return (
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z" />
          </svg>
        );
      case "points_earned":
        return (
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2L15 9H22L16 14L19 21L12 16.5L5 21L8 14L2 9H9L12 2Z" />
          </svg>
        );
      case "order_status":
        return (
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M20 4H4c-1.11 0-1.99.89-1.99 2L2 18c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V6c0-1.11-.89-2-2-2zm0 14H4v-6h16v6zm0-10H4V6h16v2z" />
          </svg>
        );
      case "level_up":
        return (
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2L15 9H22L16 14L19 21L12 16.5L5 21L8 14L2 9H9L12 2Z" />
          </svg>
        );
      case "inactivity":
        return (
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z" />
          </svg>
        );
      default:
        return (
          <svg viewBox="0 0 24 24" fill="currentColor">
            <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" />
          </svg>
        );
    }
  };

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  if (loading && notifications.length === 0) {
    return (
      <div className={styles.notificationsTab}>
        <div className={styles.loading}>Загрузка уведомлений...</div>
      </div>
    );
  }

  return (
    <div className={styles.notificationsTab}>
      {error && (
        <div className={styles.errorBanner}>
          {error}
          <button
            onClick={loadNotifications}
            className={styles.markAllReadBtn}
            style={{ marginLeft: 12 }}
          >
            Повторить
          </button>
        </div>
      )}

      {notifications.length > 0 && unreadCount > 0 && (
        <div className={styles.notificationsHeader}>
          <button onClick={markAllAsRead} className={styles.markAllReadBtn}>
            Отметить все как прочитанные ({unreadCount})
          </button>
        </div>
      )}

      {notifications.length > 0 ? (
        notifications.map((notification) => (
          <div
            key={notification.id}
            className={`${styles.notificationItem} ${!notification.isRead ? styles.unread : ""}`}
            onClick={() => !notification.isRead && markAsRead(notification.id)}
          >
            <div className={styles.notificationIcon}>
              {getNotificationIcon(notification.type)}
            </div>
            <div className={styles.notificationContent}>
              <h4 className={styles.notificationTitle}>{notification.title}</h4>
              <p className={styles.notificationMessage}>
                {notification.message}
              </p>
              <div className={styles.notificationMeta}>
                <span className={styles.notificationTime}>
                  {relativeTime(notification.createdAt)}
                </span>
              </div>
            </div>
            {!notification.isRead && (
              <div className={styles.notificationUnreadDot}></div>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                deleteNotification(notification.id);
              }}
              className={styles.deleteNotificationBtn}
              title="Удалить"
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z" />
              </svg>
            </button>
          </div>
        ))
      ) : (
        <div className={styles.noContent}>
          <svg width="64" height="64" viewBox="0 0 24 24" fill="#6c757d">
            <path d="M12 22c1.1 0 2-.9 2-2h-4c0 1.1.9 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z" />
          </svg>
          <h3>Новых уведомлений нет</h3>
          <p>Здесь будут появляться важные уведомления и обновления</p>
        </div>
      )}
    </div>
  );
};

export default NotificationsTab;
