import { useEffect } from "react";
import styles from "./ShopPage.module.css";

/**
 * SizeTableModal — таблица размеров одежды (кнопка «Таблица размеров»
 * в карточке и в модалке товара, новый дизайн Р1).
 * Мужская/унисекс размерная сетка мерча клуба; женские модели посадки
 * соответствуют тому же буквенному ряду.
 */
const SIZE_TABLE = [
  { size: "S", height: "164–170", chest: "88–92" },
  { size: "M", height: "170–176", chest: "96–100" },
  { size: "L", height: "176–182", chest: "104–108" },
  { size: "XL", height: "182–188", chest: "112–116" },
  { size: "XXL", height: "188–194", chest: "120–124" },
];

const SizeTableModal = ({ onClose }) => {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className={styles.modalOverlay} onClick={onClose} role="dialog">
      <div
        className={styles.sizeTableCard}
        onClick={(e) => e.stopPropagation()}
        aria-label="Таблица размеров"
      >
        <button
          className={styles.modalClose}
          onClick={onClose}
          aria-label="Закрыть"
        >
          ×
        </button>
        <h2 className={styles.sizeTableTitle}>Таблица размеров</h2>
        <table className={styles.sizeTable}>
          <thead>
            <tr>
              <th>Размер</th>
              <th>Рост, см</th>
              <th>Обхват груди, см</th>
            </tr>
          </thead>
          <tbody>
            {SIZE_TABLE.map((row) => (
              <tr key={row.size}>
                <td className={styles.sizeTableSize}>{row.size}</td>
                <td>{row.height}</td>
                <td>{row.chest}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={styles.sizeTableNote}>
          Обхват груди измеряется по наиболее выступающим точкам, рост — без
          обуви. Если параметры на границе двух размеров — берите больший. Обмен
          мерча — в течение 14 дней с биркой.
        </p>
      </div>
    </div>
  );
};

export default SizeTableModal;
