import React, {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import styles from "./Tabs.module.css";

/*
 * Tab / TabList / TabPanel — таб-бар личного кабинета (PAGE_TYPE = tabs).
 *
 * Компоненты построены строго на токенах DESIGN.md §12 и повторяют паттерн
 * WAI-ARIA APG «Tabs with Automatic Activation»:
 *   - role="tablist" → role="tab" (roving tabindex, aria-selected,
 *     aria-controls) → role="tabpanel" (aria-labelledby);
 *   - клавиатура: ←/→ (с циклическим переходом), Home/End; фокус и
 *     активация переключаются вместе;
 *   - активный таб сохраняется в URL (?tab=) — глубинные ссылки работают,
 *     состояние восстанавливается (спека профиля, правило 8).
 *
 * Ink-bar — скользящий индикатор под активным табом: позиция считается из
 * DOM (offsetLeft/offsetWidth активной кнопки) и анимируется ТОЛЬКО
 * transform (анти-паттерн А9: width/top не анимируем — ширина обновляется
 * мгновенно, слайд — за счёт translateX). prefers-reduced-motion гасит
 * переход глобальным сниппетом .profilePage.
 *
 * Это кандидаты в общую библиотеку src/components/ui — пока живут в папке
 * страницы, чтобы не трогать чужие модули (вынесено в «Общие изменения»
 * отчёта по конвейеру).
 */

const Tab = ({
  tabKey,
  label,
  Icon,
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
    <span className={styles.tabIcon} aria-hidden="true">
      <Icon size={16} />
    </span>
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

export const TabList = ({ tabs, activeKey, onChange, ariaLabel, controlsId }) => {
  const listRef = useRef(null);
  const buttonRefs = useRef(new Map());
  const [ink, setInk] = useState({ left: 0, width: 0, ready: false });
  // Подсказка прокрутки таб-бара: затухания по краям, когда есть скрытые
  // вкладки (мобильный паттерн «полоса с фейдом», не голый обрез)
  const [scrollHints, setScrollHints] = useState({ left: false, right: false });

  const activeIndex = Math.max(
    0,
    tabs.findIndex((t) => t.key === activeKey),
  );

  /* Позиция ink-bar: считаем из DOM активной кнопки. Пересчёт — при смене
     таба, при ресайзе контейнера и при ресайзе самих кнопок (шрифт
     догрузился, счётчик пришёл из данных). */
  const measureInk = useCallback(() => {
    const el = buttonRefs.current.get(activeKey);
    const list = listRef.current;
    if (!el || !list) return;
    const left = el.offsetLeft;
    // Ширина индикатора — по текстовой части без счётчика (оптика):
    // подложка таба шире индикатора, линия подчёркивает слово.
    const label = el.querySelector(`.${styles.tabLabel}`);
    const width = label
      ? Math.min(label.offsetWidth + 4, el.offsetWidth - 8)
      : el.offsetWidth;
    setInk((prev) =>
      prev.left === left && prev.width === width && prev.ready
        ? prev
        : { left, width, ready: true },
    );
  }, [activeKey]);

  useLayoutEffect(() => {
    measureInk();
  }, [measureInk, tabs]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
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
    if (!list || typeof ResizeObserver === "undefined") return;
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
          Icon={tab.Icon}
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
      <span
        className={styles.inkBar}
        style={{
          transform: `translateX(${ink.left}px)`,
          width: ink.ready ? `${ink.width}px` : 0,
        }}
        aria-hidden="true"
      />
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
