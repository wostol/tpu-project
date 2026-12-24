import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./SegmentedControl.module.css";

/*
 * SegmentedControl — ОБЩИЙ сегмент-переключатель приложения.
 *
 * Зачем: до v4.1 на четырёх страницах жили четыре разные реализации
 * одного и того же контрола — афиша (пилюля 999px, navy-заливка), баллы
 * (квадрат 8px, brand-tint), полка трофеев (квадрат 4px, navy), уведомле-
 * ния (8px, brand-tint). Внешний вид расходился, «активная» плашка
 * переключалась мгновенно, без движения. Теперь одна геометрия, одна
 * палитра и один жест — везде (DESIGN.md §5.0: «одинаковые жесты на
 * одинаковые действия во всех углах продукта»).
 *
 * Устройство:
 *   • Трек — «колодец» surface-well с hairline-кольцом (§2.1/§4);
 *   • Thumb — единственный активный сегмент: заливка --brand-fill,
 *     текст --color-on-brand (§6.3 primary-роль; в dark #1d5f9a + белый
 *     6.65 ✓). Скользит между сегментами — это и есть «плавный переход»:
 *     transform + width, --dur-short, --ease-out-quart (§5.1);
 *   • Счётчик — бейдж с tabular-nums; tone="success" даёт зелёную пару
 *     §2.6 (непрочитанные), на активном сегменте любой бейдж становится
 *     белилами 18% (--on-navy-hairline);
 *   • Клавиатура: ←/→/Home/End + roving tabindex в вариантах tabs и
 *     radio (§7.2), в pressed — обычные кнопки по Tab.
 *
 * Варианты семантики (§7.2: tablist только с panel+aria-controls):
 *   variant="tabs"    — role=tablist/tab, aria-selected, aria-controls
 *                       на сегменте (афиша: панели рендерятся в EventsPage);
 *   variant="radio"   — role=radiogroup/radio, aria-checked, roving
 *                       tabindex (баллы, уведомления — взаимоисключающий
 *                       фильтр);
 *   variant="pressed" — role=group + aria-pressed (полка трофеев,
 *                       пресеты периода: у кнопок нет ни панели, ни
 *                       радио-семантики — это тумблеры).
 *
 * Состояние живёт у родителя (value/onChange); URL-привязка фильтров
 * не меняется — компонент не знает про searchParams.
 *
 * size="sm"   — компактные пресеты (Семестр/Месяц/Всё время);
 * block="mobile" — на ≤768px трек растягивается на ширину, сегменты
 *                  делят её поровну (как раньше делала афиша и полка);
 * block="always" — трек всегда на всю ширину контейнера.
 *
 * Доступность: подпись трека — aria-label (обязательна); счётчики
 * aria-hidden (итог дублируют live-регионы страниц, §7.2); фокус-кольцо
 * рисуется ВНУТРЬ сегмента (outline-offset отрицательный), чтобы его не
 * срезал горизонтальный скролл узкого экрана. prefers-reduced-motion
 * выключает скольжение — thumb встаёт на место мгновенно (§5.1).
 */

const isNavigationKey = (key) =>
  key === "ArrowRight" || key === "ArrowLeft" || key === "Home" || key === "End";

const SegmentedControl = ({
  items,
  value,
  onChange,
  label,
  variant = "pressed",
  size = "md",
  block = null,
  className = "",
}) => {
  const trackRef = useRef(null);
  const btnRefs = useRef(new Map());
  const [thumb, setThumb] = useState({ x: 0, w: 0, ready: false });

  const activeIndex = items.findIndex((item) => item.key === value);
  const hasActive = activeIndex !== -1;

  /* --- Геометрия thumb: замер активной кнопки относительно трека ----- */
  const measure = useCallback(() => {
    const track = trackRef.current;
    const btn = btnRefs.current.get(value);
    if (!track || !btn) return;
    const trackRect = track.getBoundingClientRect();
    const btnRect = btn.getBoundingClientRect();
    /* clientLeft — ширина рамки трека: absolute-начало отсчитывается
       от padding-box, а getBoundingClientRect — от border-box. */
    const x = btnRect.left - trackRect.left - track.clientLeft;
    const w = btnRect.width;
    setThumb((prev) =>
      Math.abs(prev.x - x) < 0.5 && Math.abs(prev.w - w) < 0.5
        ? prev
        : { x, w, ready: true },
    );
  }, [value]);

  /* Первый замер — до первой отрисовки (useLayoutEffect): thumb
     появляется сразу на месте, без скольжения «из нуля». */
  useLayoutEffect(() => {
    measure();
  }, [measure]);

  /* Шрифты, смена счётчиков, data-font=large, узкий экран — пересчёт
     по ResizeObserver: слушаем трек И каждую кнопку (счётчик может
     изменить ширину кнопки, не изменив трек). */
  useEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(track);
    btnRefs.current.forEach((el) => el && ro.observe(el));
    return () => ro.disconnect();
  }, [measure, items]);

  /* --- Клавиатура: ←/→/Home/End (только tabs и radio, §7.2) ---------- */
  const handleKeyDown = (e) => {
    if (variant === "pressed" || !isNavigationKey(e.key)) return;
    e.preventDefault();
    let next;
    if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else {
      const dir = e.key === "ArrowRight" ? 1 : -1;
      next = (activeIndex + dir + items.length * 2) % items.length;
    }
    const item = items[next];
    if (!item || item.disabled) return;
    onChange?.(item.key);
    requestAnimationFrame(() => btnRefs.current.get(item.key)?.focus());
  };

  const handleClick = (item) => {
    if (item.disabled) return;
    onChange?.(item.key);
  };

  const trackRole =
    variant === "tabs" ? "tablist" : variant === "radio" ? "radiogroup" : "group";

  const trackClasses = [
    styles.track,
    size === "sm" ? styles.trackSm : "",
    block === "mobile" ? styles.trackBlockMobile : "",
    block === "always" ? styles.trackBlock : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={trackRef}
      role={trackRole}
      aria-label={label}
      className={trackClasses}
      onKeyDown={handleKeyDown}
    >
      {hasActive && (
        <span
          className={styles.thumb}
          style={{
            transform: `translateX(${thumb.x}px)`,
            width: `${thumb.w}px`,
          }}
          aria-hidden="true"
        />
      )}
      {items.map((item, i) => {
        const active = item.key === value;
        const buttonProps = {
          ref: (el) => {
            if (el) btnRefs.current.set(item.key, el);
            else btnRefs.current.delete(item.key);
          },
          type: "button",
          className: active ? `${styles.btn} ${styles.btnActive}` : styles.btn,
          onClick: () => handleClick(item),
          "data-active": active ? "true" : "false",
        };

        if (variant === "tabs") {
          /* Roving tabindex: фокус ходит только по активному табу,
             стрелки двигают выбор (automatic activation). */
          buttonProps.role = "tab";
          buttonProps["aria-selected"] = active;
          buttonProps.tabIndex = active ? 0 : -1;
          if (item.id) buttonProps.id = item.id;
          if (item.ariaControls)
            buttonProps["aria-controls"] = item.ariaControls;
        } else if (variant === "radio") {
          buttonProps.role = "radio";
          buttonProps["aria-checked"] = active;
          buttonProps.tabIndex = active ? 0 : -1;
        } else {
          buttonProps["aria-pressed"] = active;
        }

        if (item.disabled) buttonProps.disabled = true;

        return (
          <button key={item.key} {...buttonProps}>
            {item.label}
            {item.count !== undefined && item.count !== null && (
              <span
                className={`${styles.count} ${
                  item.tone === "success" ? styles.countSuccess : ""
                }`}
                aria-hidden="true"
              >
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
};

export default SegmentedControl;
