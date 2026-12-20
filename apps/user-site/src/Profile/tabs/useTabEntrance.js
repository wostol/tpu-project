import { useCallback, useLayoutEffect, useState } from "react";
import gsap from "gsap";

/*
 * useTabEntrance — GSAP-появление контента вкладки ЛК.
 *
 * Возвращает callback-ref. Когда корень вкладки появляется в DOM
 * (переключение таба — новый mount; вкладки со скелетоном — корень
 * контента монтируется ПОСЛЕ загрузки данных), верхнеуровневые секции
 * плавно въезжают: fade + подъём, каскад ≤ 70 мс на секцию и не longer
 * 500 мс суммарно (§5 DESIGN.md), кривая power3.out, только
 * transform/opacity.
 *
 * prefers-reduced-motion: анимация полностью отключается — контент
 * просто появляется. gsap.context + revert: инлайновые стили снимаются
 * при размонтировании, нет «мигания» при уходе с вкладки.
 */

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia(REDUCED_QUERY).matches;

export const useTabEntrance = () => {
  const [node, setNode] = useState(null);

  const ref = useCallback((el) => {
    setNode(el);
  }, []);

  useLayoutEffect(() => {
    if (!node || prefersReducedMotion()) return undefined;

    const items = Array.from(node.children);
    if (items.length === 0) return undefined;

    // Каскад: 70 мс на секцию, но суммарно не дольше 500 мс (§5).
    const stagger = Math.min(0.07, 0.5 / items.length);

    const ctx = gsap.context(() => {
      gsap.fromTo(
        items,
        { autoAlpha: 0, y: 16 },
        {
          autoAlpha: 1,
          y: 0,
          duration: 0.45,
          ease: "power3.out",
          stagger,
          clearProps: "opacity,visibility,transform",
          overwrite: "auto",
        },
      );
    }, node);

    return () => ctx.revert();
  }, [node]);

  return ref;
};

export default useTabEntrance;
