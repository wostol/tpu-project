import { useCallback } from "react";
import { useToast } from "./Toast";
import styles from "./Notification.module.css";

/**
 * Notification — адаптер старого API к глобальным тостам.
 *
 * F-023 / B-010: раньше у каждой страницы был свой toast-контейнер, а
 * стили .notification дублировались в ShopPage/CartPage. Теперь единственный
 * источник — <ToastProvider> + useToast() (components/ui/Toast.jsx).
 *
 * Этот модуль оставлен для страниц, которые ещё не переведены на useToast
 * (CartPage): их вызовы addNotification(...) попадают в общую очередь,
 * а <ToastContainer> ничего не рендерит — тост уже живёт в портале.
 *
 * Новые экраны используют напрямую:
 *   const toast = useToast();
 *   toast.product("Добавлено в корзину", { description, action });
 */

export function useNotifications() {
  const toast = useToast();

  // Совместимость: старые вызовы передают (title, message, options).
  const addNotification = useCallback(
    (title, message, options = {}) => {
      const { variant, link, action, duration } = options;
      toast.push({
        title,
        description: message,
        variant: variant === "error" ? "error" : (variant ?? "success"),
        intent:
          variant === "error"
            ? "error"
            : variant === "info"
              ? "info"
              : variant === "warning"
                ? "warning"
                : "success",
        link,
        action,
        duration,
      });
    },
    [toast],
  );

  return {
    notifications: [],
    addNotification,
    removeNotification: () => {},
  };
}

export const ToastContainer = () => null;

export default ToastContainer;
