import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import styles from "./Dialog.module.css";

/**
 * Dialog — базовый модальный диалог дизайн-системы (DESIGN.md v2/v3 §6).
 *
 * Что зашито сюда (канон §6 «Modal»):
 *   • ширина 620 (size="default") / 460 (size="confirm");
 *   • рендер через портал в body + role="dialog" + aria-modal="true"
 *     + aria-labelledby (заголовок) / aria-describedby (опционально);
 *   • фокус переносится на первый безопасный элемент ([data-autofocus],
 *     иначе первый фокусируемый), Tab/Shift+Tab циклятся внутри (trap),
 *     «убежавший» фокус возвращается focusin-стражем;
 *   • Esc закрывает ТОЛЬКО верхний диалог (стек), клик по подложке —
 *     тоже закрывает (отключается closeOnBackdrop=false);
 *   • фокус возвращается на элемент-открыватель (или returnFocusRef,
 *     если потребитель хочет вернуть фокус в конкретный контрол);
 *   • фон под оверлеем получает inert (§6: «inert на фоне») — клики и
 *     фокус не уходят под диалог; хосты оверлеев помечены
 *     data-overlay-root и не гаснут (тосты живут поверх диалогов);
 *   • скролл страницы блокируется c компенсацией скроллбара;
 *   • exit-анимация: элемент остаётся в DOM на время closing (200ms),
 *     reopen в процессе закрытия прерывает выход (прерываемость §5);
 *   • phone (<768px) — bottom sheet с grab handle (§8: sheet вместо
 *     dialog; up 320 / down 200);
 *   • prefers-reduced-motion — crossfade без перемещения (§5).
 *
 * Диалог не знает про кнопки: содержимое и футер задаёт потребитель.
 * ConfirmDialog и MapModal собраны на этом примитиве.
 */

const EXIT_MS = 220; /* > --dur-modal-out (200ms) + запас на paint */

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

/* Стек открытых диалогов: Esc и backdrop-клик обрабатывает только
   верхний — вложенные диалоги не закрываются «пачкой». */
const STACK = [];

/* inert фона (§6): пока стек не пуст, все дети body без
   data-overlay-root получают inert. Тост-хост и хосты диалогов
   помечены атрибутом и остаются активными. */
function refreshInert() {
  if (typeof document === "undefined") return;
  Array.from(document.body.children).forEach((el) => {
    if (!(el instanceof HTMLElement)) return;
    if (el.hasAttribute("data-overlay-root")) {
      el.removeAttribute("inert");
    } else if (STACK.length > 0) {
      el.setAttribute("inert", "");
    } else {
      el.removeAttribute("inert");
    }
  });
}

const Dialog = ({
  isOpen,
  onClose,
  title,
  size = "default",
  closeOnBackdrop = true,
  closeOnEsc = true,
  returnFocusRef = null,
  padded = true,
  describedbyId = null,
  children,
}) => {
  const [phase, setPhase] = useState("closed"); // closed | open | closing
  const hostRef = useRef(null);
  const openerRef = useRef(null);
  const wasOpenRef = useRef(false);
  const titleId = useId();

  /* Открытие/закрытие с exit-анимацией. Reopen во время closing
     отменяет выход: фаза возвращается в open, элемент не размонтируется. */
  useEffect(() => {
    if (isOpen) {
      setPhase((p) => (p === "open" ? p : "open"));
      return undefined;
    }
    setPhase((p) => (p === "closed" ? p : "closing"));
    const t = setTimeout(() => setPhase("closed"), EXIT_MS);
    return () => clearTimeout(t);
  }, [isOpen]);

  /* Запоминаем opener ДО того, как inert погасит фон и activeElement
     уйдёт в body. returnFocusRef (если передан) приоритетнее — например,
     MapModal возвращает фокус в селект, а не в кнопку «Выбрать на карте». */
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      openerRef.current = document.activeElement;
    }
    wasOpenRef.current = isOpen;
  }, [isOpen]);

  if (phase === "closed" || typeof document === "undefined") return null;

  return createPortal(
    <div ref={hostRef} className={styles.host} data-overlay-root="">
      <DialogInner
        phase={phase}
        onClose={onClose}
        closeOnBackdrop={closeOnBackdrop}
        closeOnEsc={closeOnEsc}
        title={title}
        titleId={titleId}
        describedbyId={describedbyId}
        size={size}
        padded={padded}
        hostRef={hostRef}
        openerRef={openerRef}
        returnFocusRef={returnFocusRef}
      >
        {children}
      </DialogInner>
    </div>,
    document.body,
  );
};

const DialogInner = ({
  phase,
  onClose,
  closeOnBackdrop,
  closeOnEsc,
  title,
  titleId,
  describedbyId,
  size,
  padded,
  hostRef,
  openerRef,
  returnFocusRef,
  children,
}) => {
  const boxRef = useRef(null);
  const closing = phase === "closing";

  /* Жизненный цикл диалога: стек + inert + lock scroll + стартовый
     фокус. Cleanup: разблокировка, снятие с стека, возврат фокуса. */
  useEffect(() => {
    const host = hostRef.current;
    if (host) STACK.push(host);
    refreshInert();

    const prevOverflow = document.body.style.overflow;
    const prevPaddingRight = document.body.style.paddingRight;
    const scrollbar =
      window.innerWidth - document.documentElement.clientWidth;
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;
    document.body.style.overflow = "hidden";

    const raf = requestAnimationFrame(() => {
      const box = boxRef.current;
      if (!box) return;
      const target =
        box.querySelector("[data-autofocus]") ||
        box.querySelector(FOCUSABLE);
      target?.focus?.();
    });

    return () => {
      cancelAnimationFrame(raf);
      const i = host ? STACK.indexOf(host) : -1;
      if (i !== -1) STACK.splice(i, 1);
      refreshInert();
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPaddingRight;
      const restore = returnFocusRef?.current || openerRef.current;
      restore?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Esc (только верхнему диалогу) + Tab-trap + focusin-страж. */
  useEffect(() => {
    const host = hostRef.current;

    const onKeyDown = (e) => {
      if (STACK[STACK.length - 1] !== host) return;
      if (e.key === "Escape") {
        if (!closeOnEsc) return;
        e.preventDefault();
        onClose?.();
        return;
      }
      if (e.key === "Tab") {
        const box = boxRef.current;
        if (!box) return;
        const items = Array.from(box.querySelectorAll(FOCUSABLE)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement,
        );
        if (items.length === 0) return;
        const first = items[0];
        const last = items[items.length - 1];
        const inside = box.contains(document.activeElement);
        if (e.shiftKey && (document.activeElement === first || !inside)) {
          e.preventDefault();
          last.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last || !inside)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const onFocusIn = (e) => {
      const box = boxRef.current;
      if (box && !box.contains(e.target)) {
        (
          box.querySelector("[data-autofocus]") ||
          box.querySelector(FOCUSABLE)
        )?.focus?.();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
    };
  }, [closeOnEsc, onClose, hostRef]);

  return (
    <div
      className={`${styles.backdrop}${closing ? ` ${styles.backdropClosing}` : ""}`}
      onClick={closeOnBackdrop ? onClose : undefined}
    >
      <div
        ref={boxRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedbyId || undefined}
        className={`${styles.dialog}${size === "confirm" ? ` ${styles.dialogConfirm}` : ""}${closing ? ` ${styles.dialogClosing}` : ""}`}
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
            onClick={onClose}
            aria-label="Закрыть окно"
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
              focusable="false"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div
          className={`${styles.body}${padded ? ` ${styles.bodyPadded}` : ""}`}
        >
          {children}
        </div>
      </div>
    </div>
  );
};

export default Dialog;
