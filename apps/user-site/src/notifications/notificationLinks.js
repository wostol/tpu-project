/**
 * notificationLinks — чистый резолвер диплинков уведомлений.
 *
 * Жил в NotificationsBell.jsx, но теперь нужен и глобальному стору
 * уведомлений (тост о новой записи ведёт в сущность). Импорт стора из
 * JSX-модуля колокольчика создал бы цикл bell → store → bell, поэтому
 * резолвер переехал в чистый модуль без зависимостей; колокольчик
 * реэкспортирует его для обратной совместимости (NotificationsTab
 * импортирует routeForNotification оттуда).
 *
 * event/team → /event/{id} (заявки в команду рассматриваются на странице
 * мероприятия); order → /profile/orders/{id}; achievement →
 * /profile?tab=achievements; points/level/profile → /profile;
 * прочее → /profile (страницы /notifications нет — осознанный фолбэк).
 */

const linkIdOf = (n) =>
  n.linkId ?? n.entityId ?? n.data?.eventId ?? n.data?.orderId ?? null;
const linkTypeOf = (n) => n.linkType ?? n.entityType ?? null;

export const routeForNotification = (n) => {
  if (!n) return "/profile";
  if (
    typeof n.link === "string" &&
    n.link.startsWith("/") &&
    !n.link.startsWith("//")
  ) {
    return n.link;
  }
  const id = linkIdOf(n);
  switch (linkTypeOf(n)) {
    case "event":
    case "team":
      return id != null ? `/event/${id}` : "/events";
    case "order":
      return id != null ? `/profile/orders/${id}` : "/profile?tab=orders";
    case "achievement":
      return "/profile?tab=achievements";
    case "profile":
    case "points":
    case "shop":
      return "/profile";
    default:
      break;
  }
  const text = `${n.type ?? ""} ${n.title ?? ""}`.toLowerCase();
  if (/заявк|команд/.test(text)) return id != null ? `/event/${id}` : "/events";
  if (/меропри|событ|регистрац/.test(text)) {
    return id != null ? `/event/${id}` : "/events";
  }
  if (/заказ/.test(text)) return "/profile?tab=orders";
  if (/достиж/.test(text)) return "/profile?tab=achievements";
  return "/profile";
};
