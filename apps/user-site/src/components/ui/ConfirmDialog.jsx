import { useId } from "react";
import Dialog from "./Dialog";
import styles from "./ConfirmDialog.module.css";

/**
 * ConfirmDialog — подтверждение деструктивного/необратимого действия
 * (DESIGN.md v2/v3 §6 «Modal», §2.7 «красная solid»).
 *
 * Переписан на примитиве Dialog (портал + inert фона + focus trap +
 * Esc + возврат фокуса + sheet на phone). Публичный API сохранён
 * полностью — вызовы в MyEvents, TeamPanel, TeamsTab, SettingsTab,
 * RegistrationCard, ProtectedRoute менять не нужно.
 *
 * Канон:
 *   • ширина 460 (size="confirm" в Dialog);
 *   • заголовок 20/28 --ink-12, текст 16/24 --ink-11
 *     (white-space: pre-line — переносы «\n» сохраняются, F43);
 *   • «Отмена» — secondary (well-заливка, нейтральная), получает
 *     фокус на открытии (безопасное действие);
 *   • подтверждение — navy --brand-fill; при destructive — единственная
 *     красная solid-кнопка интерфейса: --danger-fill-strong с белым
 *     текстом ≥4.5 в обеих темах (§2.7);
 *   • isLoading: обе кнопки disabled без opacity (well + ink-10),
 *     в confirm-кнопке спиннер (loading = spinner в той же кнопке, §6);
 *   • Esc/подложка закрывают только вне isLoading.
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
  const messageId = useId();

  const requestClose = () => {
    if (!isLoading) onCancel?.();
  };

  const confirmClass = destructive ? styles.confirmDanger : styles.confirmBrand;

  return (
    <Dialog
      isOpen={isOpen}
      onClose={requestClose}
      title={title}
      size="confirm"
      closeOnBackdrop={!isLoading}
      closeOnEsc={!isLoading}
      describedbyId={messageId}
    >
      {/* F43: pre-line — переносы строк в сообщении сохраняются
          (диалоги с построчным составом). */}
      <div id={messageId} className={styles.message}>
        {message}
      </div>

      <div className={styles.actions}>
        {showCancel && (
          <button
            type="button"
            data-autofocus=""
            className={`${styles.btn} ${styles.cancel}`}
            onClick={requestClose}
            disabled={isLoading}
          >
            {cancelText}
          </button>
        )}
        <button
          type="button"
          className={`${styles.btn} ${confirmClass}`}
          onClick={onConfirm}
          disabled={isLoading}
        >
          {isLoading && <span className={styles.spinner} aria-hidden="true" />}
          {confirmText}
        </button>
      </div>
    </Dialog>
  );
};

export default ConfirmDialog;
