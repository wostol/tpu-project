/* Блокировка прокрутки фона под оверлеем.
   Счётчик: несколько оверлеев (подтверждение + карта) не конфликтуют,
   компенсация ширины скроллбара — страница не «прыгает» при открытии. */
let locks = 0;
let prevOverflow = "";
let prevPadding = "";

export function lockScroll() {
  if (typeof document === "undefined") return () => {};
  if (locks === 0) {
    const gap = window.innerWidth - document.documentElement.clientWidth;
    prevOverflow = document.body.style.overflow;
    prevPadding = document.body.style.paddingRight;
    document.body.style.overflow = "hidden";
    if (gap > 0) document.body.style.paddingRight = `${gap}px`;
  }
  locks += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks = Math.max(0, locks - 1);
    if (locks === 0) {
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPadding;
    }
  };
}
