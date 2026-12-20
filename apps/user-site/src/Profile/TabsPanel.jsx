import React, { useCallback, useLayoutEffect, useRef, useState } from "react";
import gsap from "gsap";
import styles from "./Tabs.module.css";

/*
 * Tab / TabList / TabPanel — таб-бар личного кабинета (PAGE_TYPE = tabs).
 *
 * Редизайн табов:
 *   - меню — только текст: SVG-иконки убраны (подпись самодостаточна,
 *     иконка дублировала слово и съедала ширину полосы);
 *   - зелёная полоса (ink-bar) продлена на всю ширину активного таба и
 *     лежит прямо на нижней hairline меню;
 *   - переключение анимируется GSAP: полоса скользит к новому табу
 *     (power3.out, 0.45 с), контент вкладки появляется каскадом
 *     (useTabEntrance в каждой вкладке).
 *
 * ARIA-паттерн WAI-APG «Tabs with Automatic Activation» сохранён:
 *   - role="tablist" → role="tab" (roving tabindex, aria-selected,
 *     aria-controls) → role="tabpanel" (aria-labelledby);
 *   - клавиатура: ←/→ (цикл), Home/End;
 *   - активный таб в URL (?tab=) — глубинные ссылки работают.
 *
 * prefers-reduced-motion: GSAP-твин полосы длится 0 мс (мгновенный
 * переезд), плюс глобальный сниппет .profilePage гасит CSS-переходы.
 */

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia(REDUCED_QUERY).matches;

const Tab = ({
  tabKey,
  label,
  counter,
  active,
  controlsId,
  onSelect,
  buttonRef,
}) => (
  <button
    ref={buttonRef}
    type="button"
    role="tab"
    id={`tab-${tabKey}`}
    data-tabkey={tabKey}
    aria-selected={active}
    aria-controls={controlsId}
    tabIndex={active ? 0 : -1}
    className={`${styles.tab} ${active ? styles.tabActive : ""}`}
    onClick={() => onSelect(tabKey)}
  >
    <span className={styles.tabLabel}>{label}</span>
    {counter !== null && counter !== undefined && (
      <span
        aria-hidden="true"
        className={`${styles.tabCounter} ${
          active ? styles.tabCounterActive : ""
        }`}
      >
        {counter}
      </span>
    )}
  </button>
);

export const TabList = ({
  tabs,
  activeKey,
  onChange,
  ariaLabel,
  controlsId,
}) => {
  const listRef = useRef(null);
  const inkRef = useRef(null);
  const buttonRefs = useRef(new Map());
  // Позиция полосы в ref, а не в state: GSAP сам доводит элемент до
  // цели, ререндер для анимации не нужен.
  const inkState = useRef({ left: 0, width: 0, ready: false });
  // Подсказка прокрутки таб-бара: затухания по краям, когда есть скрытые
  // вкладки (мобильный паттерн «полоса с фейдом», не голый обрез)
  const [scrollHints, setScrollHints] = useState({ left: false, right: false });

  const activeIndex = Math.max(
    0,
    tabs.findIndex((t) => t.key === activeKey),
  );

  /* Позиция ink-bar: из DOM активной кнопки (offsetLeft/offsetWidth —
     полоса на всю ширину таба). Первый замер — мгновенный gsap.set,
     дальнейшие — скольжение gsap.to. Пересчёт — при смене таба, ресайзе
     контейнера и самих кнопок (шрифт догрузился, счётчик пришёл). */
  const measureInk = useCallback(() => {
    const el = buttonRefs.current.get(activeKey);
    if (!el || !inkRef.current) return;
    const left = el.offsetLeft;
    const width = el.offsetWidth;
    const prev = inkState.current;
    if (prev.ready && prev.left === left && prev.width === width) return;
    const firstMeasure = !prev.ready;
    inkState.current = { left, width, ready: true };
    if (firstMeasure || prefersReducedMotion()) {
      gsap.set(inkRef.current, { x: left, width });
    } else {
      gsap.to(inkRef.current, {
        x: left,
        width,
        duration: 0.45,
        ease: "power3.out",
        overwrite: "auto",
      });
    }
  }, [activeKey]);

  useLayoutEffect(() => {
    measureInk();
  }, [measureInk, tabs]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(measureInk);
    ro.observe(list);
    buttonRefs.current.forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [measureInk, tabs]);

  /* Пересчёт фейдов прокрутки: при скролле и после изменения размеров. */
  const updateScrollHints = useCallback(() => {
    const el = listRef.current;
    if (!el) return;
    const left = el.scrollLeft > 4;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setScrollHints((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right },
    );
  }, []);

  useLayoutEffect(() => {
    updateScrollHints();
  }, [updateScrollHints, tabs]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(updateScrollHints);
    ro.observe(list);
    return () => ro.disconnect();
  }, [updateScrollHints, tabs]);

  /* Клавиатурная навигация: ←/→ с циклом, Home/End (APG). */
  const onKeyDown = (e) => {
    let nextKey = null;
    if (e.key === "ArrowRight") {
      nextKey = tabs[(activeIndex + 1) % tabs.length].key;
    } else if (e.key === "ArrowLeft") {
      nextKey = tabs[(activeIndex - 1 + tabs.length) % tabs.length].key;
    } else if (e.key === "Home") {
      nextKey = tabs[0].key;
    } else if (e.key === "End") {
      nextKey = tabs[tabs.length - 1].key;
    }
    if (nextKey) {
      e.preventDefault();
      onChange(nextKey);
      requestAnimationFrame(() => {
        const el = buttonRefs.current.get(nextKey);
        el?.focus();
        el?.scrollIntoView({
          block: "nearest",
          inline: "nearest",
        });
      });
    }
  };

  return (
    <div
      ref={listRef}
      className={`${styles.tabList} ${
        scrollHints.left ? styles.tabListScrollLeft : ""
      } ${scrollHints.right ? styles.tabListScrollRight : ""}`}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      onScroll={updateScrollHints}
    >
      {tabs.map((tab) => (
        <Tab
          key={tab.key}
          tabKey={tab.key}
          label={tab.label}
          counter={tab.counter}
          active={tab.key === activeKey}
          controlsId={controlsId}
          onSelect={onChange}
          buttonRef={(el) => {
            if (el) buttonRefs.current.set(tab.key, el);
            else buttonRefs.current.delete(tab.key);
          }}
        />
      ))}
      <span ref={inkRef} className={styles.inkBar} aria-hidden="true" />
    </div>
  );
};

export const TabPanel = ({ id, labelledBy, className = "", children }) => (
  <div
    id={id}
    className={className}
    role="tabpanel"
    aria-labelledby={labelledBy}
  >
    {children}
  </div>
);
