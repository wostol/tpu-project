import { useCallback, useEffect, useId, useRef } from "react";
import styles from "./ConfirmDialog.module.css";

/**
 * ConfirmDialog — подтверждение деструктивного/необратимого действия.
 *
 * F10 (P1, дизайн-аудит): раньше не было ни role="dialog", ни aria-modal,
 * ни focus trap, ни Esc, ни возврата фокуса. Теперь полная семантика:
 *   - role="dialog" + aria-modal="true", aria-labelledby/-describedby;
 *   - фокус попадает на первый безопасный элемент (кнопка «Отмена»),
 *     Tab/Shift+Tab циклятся внутри диалога, Esc закрывает;
 *   - фокус возвращается на элемент, открывший диалог;
 *   - скролл страницы заблокирован, клик по подложке закрывает.
 *
 * F43: message рендерится с white-space: pre-line — переносы строк
 * («\n») в сообщении сохраняются (диалог оплаты корзины).
 *
 * destructive=true — красная confirm-кнопка (удаление/отмена);
 * иначе — фирменный navy (нейтральное подтверждение).
 */
const ConfirmDialog = ({
  isOpen,
  title,
  message,
  onConfirm,
  onCancel,
  confirmText = "Подтвердить",
  cancelText = "Отмена",
  isLoading = false,
  showCancel = true,
  destructive = false,
}) => {
  const titleId = useId();
  const messageId = useId();
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const restoreFocusRef = useRef(null);

  // Куда вернётся фокус: элемент, открывший диалог.
  useEffect(() => {
    if (isOpen) {
      restoreFocusRef.current = document.activeElement;
    }
  }, [isOpen]);

  const handleCancel = useCallback(() => {
    if (!isLoading) onCancel?.();
  }, [isLoading, onCancel]);

  // Esc + focus trap + возврат фокуса.
  useEffect(() => {
    if (!isOpen) return undefined;

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleCancel();
        return;
      }
      if (e.key === "Tab") {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const focusables = dialog.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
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
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      restoreFocusRef.current?.focus?.();
    };
  }, [isOpen, handleCancel]);

  // Блокировка прокрутки страницы при открытом диалоге.
  useEffect(() => {
    if (isOpen) {
      document.body.classList.add(styles.noScroll);
    } else {
      document.body.classList.remove(styles.noScroll);
    }
    return () => {
      document.body.classList.remove(styles.noScroll);
    };
  }, [isOpen]);

  // Начальный фокус: «Отмена» (безопасное действие), иначе confirm.
  useEffect(() => {
    if (isOpen) {
      requestAnimationFrame(() => {
        (showCancel ? cancelRef.current : dialogRef.current)?.focus?.();
      });
    }
  }, [isOpen, showCancel]);

  if (!isOpen) return null;

  return (
    <div className={styles.overlay} onClick={handleCancel}>
      <div
        ref={dialogRef}
        className={`${styles.dialog} ${
          destructive ? styles.dialogDestructive : ""
        }`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className={styles.title} id={titleId}>
          {title}
        </h3>
        <div className={styles.message} id={messageId}>
          {message}
        </div>
        <div className={styles.actions}>
          {showCancel && (
            <button
              ref={cancelRef}
              type="button"
              className={`${styles.btn} ${styles.btnCancel}`}
              onClick={handleCancel}
              disabled={isLoading}
            >
              {cancelText}
            </button>
          )}
          <button
            type="button"
            className={`${styles.btn} ${styles.btnConfirm}`}
            onClick={onConfirm}
            disabled={isLoading}
            autoFocus={!showCancel}
          >
            {isLoading ? "Загрузка..." : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDialog;
