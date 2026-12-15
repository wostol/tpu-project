import { useCallback, useEffect, useRef, useState } from "react";

/**
 * useTabList — клавиатурная навигация табов по паттерну WAI-ARIA Tabs
 * (automatic activation: стрелка двигает и фокус, и выбранную вкладку).
 *
 * Раньше копия этой логики жила в ProfilePage.jsx (там она родилась) и
 * «почти копия» — в EventsPage. Теперь один хук на оба таб-бара.
 *
 * Использование:
 *   const tabs = useTabList({ keys, activeKey, onActivate });
 *   <div {...tabs.tablistProps}>…
 *     <button {...tabs.tabProps(key)} />
 *   …
 *   <div role="tabpanel" id={tabs.panelId(key)} aria-labelledby={tabs.tabId(key)}>
 *
 * Правила (UX-спека профиля, раздел «Оболочка»):
 *   role=tablist/tab, aria-selected, roving tabindex, ←/→, Home/End,
 *   aria-controls ↔ id панели.
 */

export const useTabList = ({ keys, activeKey, onActivate, label }) => {
  const listRef = useRef(null);

  const focusKey = useCallback((key) => {
    requestAnimationFrame(() => {
      const el = listRef.current?.querySelector(`[data-tabkey="${key}"]`);
      el?.focus();
    });
  }, []);

  const move = useCallback(
    (delta) => {
      const idx = keys.indexOf(activeKey);
      const nextIdx =
        (idx + delta + keys.length) % keys.length;
      const nextKey = keys[nextIdx];
      onActivate(nextKey);
      focusKey(nextKey);
    },
    [keys, activeKey, onActivate, focusKey],
  );

  const onKeyDown = useCallback(
    (e) => {
      switch (e.key) {
        case "ArrowRight":
          e.preventDefault();
          move(1);
          break;
        case "ArrowLeft":
          e.preventDefault();
          move(-1);
          break;
        case "Home":
          e.preventDefault();
          onActivate(keys[0]);
          focusKey(keys[0]);
          break;
        case "End":
          e.preventDefault();
          onActivate(keys[keys.length - 1]);
          focusKey(keys[keys.length - 1]);
          break;
        default:
          break;
      }
    },
    [move, onActivate, focusKey, keys],
  );

  const tabId = useCallback((key) => `tab-${key}`, []);
  const panelId = useCallback((key) => `tabpanel-${key}`, []);

  const tablistProps = {
    ref: listRef,
    role: "tablist",
    "aria-label": label,
    onKeyDown,
  };

  const tabProps = useCallback(
    (key) => ({
      type: "button",
      role: "tab",
      id: tabId(key),
      "data-tabkey": key,
      "aria-selected": activeKey === key,
      "aria-controls": panelId(key),
      tabIndex: activeKey === key ? 0 : -1,
    }),
    [activeKey, tabId, panelId],
  );

  const tabpanelProps = useCallback(
    (key) => ({
      role: "tabpanel",
      id: panelId(key),
      "aria-labelledby": tabId(key),
      tabIndex: -1,
    }),
    [tabId, panelId],
  );

  return { tablistProps, tabProps, tabpanelProps, tabId, panelId };
};

/**
 * Доступный сегмент-контроль (фильтр, не вкладки): кнопки с aria-pressed.
 * Slop-аудит F31/ShopPage: role="tablist" на фильтрах — ложная семантика
 * (нет панелей), правильная — группа переключателей.
 */
export const useSegmentedControl = (label) => ({
  role: "group",
  "aria-label": label,
});

/** prefers-reduced-motion — единая проверка для JS-анимаций. */
export const usePrefersReducedMotion = () => {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return reduced;
};
