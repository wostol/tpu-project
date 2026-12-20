import { useCallback, useEffect, useId, useRef } from "react";
import styles from "./Modal.module.css";

/**
 * Modal — базовый диалог DESIGN.md v2 §6.
 *
 * Правила системы, зашитые сюда:
 *   • ширина 620 (size="default") / 460 (size="confirm");
 *   • role="dialog" + aria-modal, aria-labelledby/-describedby;
 *   • фокус на первый безопасный элемент, Tab/Shift+Tab — trap внутри;
 *   • Esc закрывает, клик по подложке закрывает (можно отключить);
 *   • фокус возвращается на элемент, открывший диалог;
 *   • скролл страницы заблокирован; фон не инертится атрибутом (иначе
 *     теряется якорная навигация), но pointer-events гасятся подложкой;
 *   • на phone (<768) — bottom-sheet с grab handle (§8: sheet вместо dialog);
 *   • reduced-motion: въезд без перемещения (§5).
 *
 * Modal не знает про кнопки — содержимое и футер задаёт потребитель.
 */
const Modal = ({
  isOpen,
  onClose,
  title,
  describedbyId,
  size = "default",
  closeOnBackdrop = true,
  children,
}) => {
  const titleId = useId();
  const dialogRef = useRef(null);
  const restoreFocusRef = useRef(null);

  // Куда вернётся фокус: элемент, открывший диалог.
  useEffect(() => {
    if (isOpen) {
      restoreFocusRef.current = document.activeElement;
    }
  }, [isOpen]);

  const requestClose = useCallback(() => {
    onClose?.();
  }, [onClose]);

  // Esc + focus trap + блокировка скролла.
  useEffect(() => {
    if (!isOpen) return undefined;

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        requestClose();
        return;
      }
      if (e.key === "Tab") {
        const focusables = dialogRef.current?.querySelectorAll(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (!focusables || focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Фокус — на первый безопасный элемент (кнопка закрытия / отмена),
    // не на поле ввода: пользователь сначала читает, потом печатает.
    const dialogEl = dialogRef.current;
    const initial =
      dialogEl?.querySelector("[data-autofocus]") ||
      dialogEl?.querySelector("button:not([disabled])");
    initial?.focus();

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      restoreFocusRef.current?.focus?.();
    };
  }, [isOpen, requestClose]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.backdrop}
      onClick={closeOnBackdrop ? requestClose : undefined}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedbyId || undefined}
        className={`${styles.dialog} ${size === "confirm" ? styles.dialogConfirm : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className={styles.grab} aria-hidden="true" />
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          <button
            type="button"
            className={styles.close}
            onClick={requestClose}
            aria-label="Закрыть окно"
            data-autofocus
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className={styles.body}>{children}</div>
      </div>
    </div>
  );
};

export default Modal;
