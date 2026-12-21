import { useState } from "react";
import Dialog from "./Dialog";
import styles from "./MapModal.module.css";

/**
 * MapModal — выбор точки выдачи на схеме (DESIGN.md v2/v3 §6 «Modal»).
 *
 * Контракт данных — GET /api/shop/pickup-points (Э5/D17):
 *   { id, name, address, hours?, contact?, responsible? }
 * Бэкенд НЕ отдаёт координат, поэтому карта — честная СХЕМА кампуса,
 * а не гео-карта: пины расставлены по фиксированным слотам, номера
 * пинов = номера в списке. Никаких внешних картографических библиотек
 * (зависимости не добавляются).
 *
 * Поведение:
 *   • список и карта синхронизированы: hover/focus на пункте подсвечивает
 *     пин и наоборот (не только цветом — пин укрупняется, пункт получает
 *     well-подложку);
 *   • выбор (клик по пину или пункту) применяет точку и закрывает окно,
 *     фокус возвращается в селект точки выдачи (returnFocusRef);
 *   • Esc закрывает БЕЗ применения (канон §6);
 *   • состояние «выбрано» — не только цвет: aria-pressed на пине и
 *     пункте, пин укрупнён, у пункта бейдж «Выбрана»;
 *   • phone (<768) — bottom sheet (несёт Dialog).
 */

/* Слоты пинов на схеме (проценты ширины/высоты карты). Если точек
   больше шести — номера продолжают по кругу. */
const PIN_SLOTS = [
  { x: 32, y: 34 },
  { x: 64, y: 22 },
  { x: 78, y: 56 },
  { x: 46, y: 62 },
  { x: 20, y: 72 },
  { x: 58, y: 48 },
];

const slotFor = (index) => PIN_SLOTS[index % PIN_SLOTS.length];

const MapModal = ({
  isOpen,
  onClose,
  points = [],
  selectedId = null,
  onSelect,
  returnFocusRef = null,
}) => {
  /* Подсветка пары «пин ↔ пункт» при hover/focus с любой стороны. */
  const [hotId, setHotId] = useState(null);

  const choose = (point) => {
    onSelect?.(point.id);
    onClose?.();
  };

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Точка выдачи"
      returnFocusRef={returnFocusRef}
      padded={false}
    >
      <div className={styles.wrap}>
        {/* ── Схема кампуса ─────────────────────────────────────────── */}
        <div className={styles.mapBox}>
          {/* Иллюстрация: улицы/корпуса/река — decorative, aria-hidden.
              Вся реальная информация продублирована в списке справа. */}
          <svg
            className={styles.mapSvg}
            viewBox="0 0 400 300"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
            focusable="false"
          >
            {/* улицы */}
            <g
              stroke="var(--line-soft)"
              strokeWidth="6"
              strokeLinecap="round"
              fill="none"
            >
              <path d="M0 96 H400" />
              <path d="M150 0 V300" />
              <path d="M0 220 H400" />
            </g>
            {/* река */}
            <path
              d="M304 0 C 274 90, 344 180, 302 300"
              fill="none"
              stroke="var(--brand-tint)"
              strokeWidth="22"
              strokeLinecap="round"
              opacity="0.85"
            />
            {/* корпуса */}
            <g
              fill="var(--surface-raised)"
              stroke="var(--line)"
              strokeWidth="1"
            >
              <rect x="30" y="130" width="72" height="48" rx="6" />
              <rect x="190" y="20" width="84" height="42" rx="6" />
              <rect x="255" y="235" width="92" height="50" rx="6" />
              <rect x="330" y="128" width="54" height="64" rx="6" />
              <rect x="44" y="246" width="66" height="40" rx="6" />
            </g>
            {/* подписи улиц (иллюстрация, не UI-текст) */}
            <g fill="var(--ink-9)" fontSize="12" fontFamily="inherit">
              <text x="10" y="86">пр. Ленина</text>
              <text x="158" y="52">ул. Карпова</text>
            </g>
          </svg>

          {/* Пины: настоящие кнопки — доступны с клавиатуры, попадают
              в focus-trap диалога. Номер пина = номер пункта в списке. */}
          {points.map((point, index) => {
            const slot = slotFor(index);
            const selected = point.id === selectedId;
            const hot = hotId === point.id;
            const cls = [
              styles.pin,
              selected ? styles.pinSelected : "",
              hot && !selected ? styles.pinHot : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <button
                key={point.id}
                type="button"
                className={cls}
                style={{ left: `${slot.x}%`, top: `${slot.y}%` }}
                onClick={() => choose(point)}
                onMouseEnter={() => setHotId(point.id)}
                onMouseLeave={() => setHotId(null)}
                onFocus={() => setHotId(point.id)}
                onBlur={() => setHotId(null)}
                aria-pressed={selected}
                aria-label={`Выбрать точку выдачи: ${point.name}, ${point.address}`}
              >
                <span className={styles.pinIndex}>{index + 1}</span>
              </button>
            );
          })}
        </div>

        {/* ── Список точек ──────────────────────────────────────────── */}
        <div className={styles.list} role="list" aria-label="Точки выдачи">
          {points.map((point, index) => {
            const selected = point.id === selectedId;
            const hot = hotId === point.id;
            const rowCls = [
              styles.point,
              selected ? styles.pointSelected : "",
              hot && !selected ? styles.pointHot : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <div role="listitem" key={point.id}>
                <button
                  type="button"
                  className={rowCls}
                  onClick={() => choose(point)}
                  onMouseEnter={() => setHotId(point.id)}
                  onMouseLeave={() => setHotId(null)}
                  onFocus={() => setHotId(point.id)}
                  onBlur={() => setHotId(null)}
                  aria-pressed={selected}
                >
                  <span
                    className={`${styles.pointIndex}${selected ? ` ${styles.pointIndexSelected}` : ""}`}
                    aria-hidden="true"
                  >
                    {index + 1}
                  </span>
                  <span className={styles.pointBody}>
                    <span className={styles.pointName}>{point.name}</span>
                    <span className={styles.pointAddr}>{point.address}</span>
                    {(point.hours || point.contact) && (
                      <span className={styles.pointMeta}>
                        {[point.hours, point.contact]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    )}
                  </span>
                  {selected && <span className={styles.pointNow}>Выбрана</span>}
                </button>
              </div>
            );
          })}
          {points.length === 0 && (
            <p className={styles.empty}>
              Список точек недоступен — обновите страницу и попробуйте ещё
              раз.
            </p>
          )}
        </div>
      </div>

      <p className={styles.foot}>
        Схема кампуса: номера на карте совпадают с номерами в списке. Esc —
        закрыть без изменений.
      </p>
    </Dialog>
  );
};

export default MapModal;
