/* useAnchoredPanel.js — НОВЫЙ файл, рядом с AvatarMenu.jsx / NotificationsBell.jsx.
   Общее позиционирование выпадающих панелей шапки (баг «панель уходит вправо»).
   Прежняя схема якорилась левым краем панели к левому краю кнопки (left: rect.left)
   и считалась один раз в рендере — панель свисала вправо от кнопки и не переживала
   скролл/ресайз/сжатие шапки 80→68.
   Теперь: inline-end якорь (правый край панели = правый край кнопки), кламп по
   viewport с гаттером, динамический max-height по свободному месту, пересчёт на
   scroll(capture)/resize + контрольный замер после оседания layout.
   enabled=false (мобайл) — инлайн-позиция не задаётся, позицию даёт CSS-класс. */
import { useState, useLayoutEffect, useCallback } from "react";

const GUTTER = 12; // минимальный отступ панели от краёв viewport
const GAP = 10; // зазор между кнопкой и панелью

export default function useAnchoredPanel({
  open,
  enabled,
  anchorRef,
  panelRef,
}) {
  const [pos, setPos] = useState(null);

  const measure = useCallback(() => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    const a = anchor.getBoundingClientRect();
    // clientWidth/clientHeight — без ширины скроллбара (100vw его включает)
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const w = panel.offsetWidth;
    // inline-end: правый край панели совпадает с правым краем кнопки,
    // затем кламп, чтобы панель никогда не выходила за viewport
    const left = Math.round(
      Math.max(GUTTER, Math.min(a.right - w, vw - w - GUTTER)),
    );
    const top = Math.round(a.bottom + GAP);
    // панель всегда под кнопкой (кнопки живут в верхней шапке); высота
    // ограничивается свободным местом — список скроллится внутри панели
    const maxHeight = Math.max(96, Math.round(vh - GUTTER - top));
    setPos((prev) =>
      prev &&
      prev.top === top &&
      prev.left === left &&
      prev.maxHeight === maxHeight
        ? prev
        : { top, left, maxHeight },
    );
  }, [anchorRef, panelRef]);

  useLayoutEffect(() => {
    if (!open || !enabled) {
      setPos(null);
      return undefined;
    }
    measure(); // до первой отрисовки — без «flash» в неверной точке
    let raf = 0;
    let settle = 0;
    const schedule = () => {
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0;
          measure();
        });
      }
      // шапка сжимается transition'ом уже ПОСЛЕ последнего scroll-события —
      // контрольный замер ловит осевшую геометрию
      clearTimeout(settle);
      settle = setTimeout(measure, 260);
    };
    window.addEventListener("scroll", schedule, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", schedule, { passive: true });
    document.fonts?.ready.then(schedule).catch(() => undefined);
    return () => {
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      if (raf) cancelAnimationFrame(raf);
      clearTimeout(settle);
    };
  }, [open, enabled, measure]);

  if (!enabled) return undefined; // мобильная шторка: позицию задаёт CSS
  return pos
    ? { top: pos.top, left: pos.left, maxHeight: pos.maxHeight }
    : { visibility: "hidden" }; // первый проход до замера
}
