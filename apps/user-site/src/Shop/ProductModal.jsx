import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import styles from "./ShopPage.module.css";
import SafeImage from "../components/ui/SafeImage";
import ProductGlyph from "./ProductGlyph";
import { resolveProductMedia } from "./productMedia";
import { formatPoints } from "../lib/plural";

/**
 * ProductModal — детальная карточка товара «крупнее».
 *
 * Аудит (мобильная ревизия + P0):
 *   • всё содержимое — на одном экране, без прокрутки: окно шире
 *     (до 960px), медиа — в рамке, покупки (степпер + кнопка) — одной
 *     строкой, компактные отступы;
 *   • изображение СЛЕДУЕТ за выбранным цветом (mediaForColor): у
 *     мультицветных товаров без фото по цветам — силуэт в цвете;
 *   • размер — одна модель: склад на варианте (размер × цвет), чипы
 *     дизейблят нулевые, начальный цвет приходит с карточки.
 */
const ProductModal = ({
  product,
  initialColorId = null,
  userPoints,
  onClose,
  onAdd,
  onOpenSizeTable,
}) => {
  const variants = useMemo(
    () => (product.variants ?? []).filter((v) => v.isActive !== false),
    [product],
  );

  const colors = useMemo(
    () => [
      ...new Map(
        variants.filter((v) => v.colorId).map((v) => [v.colorId, v]),
      ).values(),
    ],
    [variants],
  );
  const hasColors = colors.length > 0;

  const sizes = useMemo(() => {
    // Уникальные размеры товара (в порядке sortOrder каталога).
    return [...new Map(variants.map((v) => [v.sizeId, v])).values()];
  }, [variants]);
  const hasRealSizes = sizes.some((v) => v.sizeCode !== "none");

  // Начальный цвет — с карточки (та же непрерывность выбора), иначе
  // первый цвет с остатком.
  const [selectedColorId, setSelectedColorId] = useState(() => {
    if (!hasColors) return null;
    if (
      initialColorId != null &&
      colors.some((c) => c.colorId === initialColorId)
    ) {
      return initialColorId;
    }
    const withStock = colors.find((c) =>
      variants.some((v) => v.colorId === c.colorId && v.stock > 0),
    );
    return withStock?.colorId ?? colors[0].colorId;
  });
  // Начальный размер: единственный «без размера» — он; для одежды —
  // первый размер с остатком выбранного цвета (пользователь может сменить).
  const initialVariant =
    variants.find(
      (v) => (!hasColors || v.colorId === selectedColorId) && v.stock > 0,
    ) ?? null;
  const [selectedSizeId, setSelectedSizeId] = useState(
    !hasRealSizes && sizes.length === 1
      ? sizes[0].sizeId
      : initialVariant
        ? initialVariant.sizeId
        : null,
  );
  const [quantity, setQuantity] = useState(1);

  // Esc закрывает модалку; блокируем прокрутку фона.
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const sizesForColor = useMemo(() => {
    const pool = hasColors
      ? variants.filter((v) => v.colorId === selectedColorId)
      : variants;
    return [...new Map(pool.map((v) => [v.sizeId, v])).values()];
  }, [variants, hasColors, selectedColorId]);

  const selectedVariant = useMemo(() => {
    const pool = hasColors
      ? variants.filter((v) => v.colorId === selectedColorId)
      : variants;
    // Точное совпадение размера: без выбора размера варианта нет.
    return pool.find((v) => v.sizeId === selectedSizeId) ?? null;
  }, [variants, hasColors, selectedColorId, selectedSizeId]);

  useEffect(() => {
    // После смены цвета размер мог стать недоступным — сбрасываем.
    if (
      selectedSizeId != null &&
      !sizesForColor.some((v) => v.sizeId === selectedSizeId)
    ) {
      const fallback =
        sizesForColor.find((v) => v.stock > 0) ?? sizesForColor[0] ?? null;
      setSelectedSizeId(fallback ? fallback.sizeId : null);
    }
  }, [sizesForColor, selectedSizeId]);

  useEffect(() => {
    setQuantity(1);
  }, [selectedColorId, selectedSizeId]);

  const stock = selectedVariant ? selectedVariant.stock : 0;
  const selectedColor = colors.find((c) => c.colorId === selectedColorId);
  const notEnough = userPoints != null ? product.points - userPoints : null;

  /* Медиа по выбранному цвету (баг-репорт): фото варианта, если оно есть;
  мультицветный товар без фото — нейтральный силуэт + бейдж с названием
  цвета и точкой-свотчем (не битая картинка и не фото другого цвета);
  одноцветный/безцветный — фото каталога, а при его отсутствии — глиф. */
  const media = useMemo(
    () => resolveProductMedia(product, selectedColorId),
    [product, selectedColorId],
  );
  const colorNeedsBadge =
    hasColors && selectedColor != null && !media.dedicated;

  const canAdd =
    selectedVariant != null &&
    stock > 0 &&
    (!hasRealSizes || selectedSizeId != null);

  const handleAdd = () => {
    if (!canAdd || !selectedVariant) return;
    onAdd(product, selectedVariant, Math.min(quantity, stock));
    onClose();
  };

  /* Наличие — только новости (аудит §2.4): «Осталось N» и «Нет».
     Константное «В наличии» не несло информации. */
  const availability = !selectedVariant
    ? null
    : stock > 0 && stock <= 5
      ? `Осталось ${stock} ${stock === 1 ? "штука" : "шт."}`
      : stock === 0
        ? "Нет в наличии"
        : null;

  return (
    <div className={styles.modalOverlay} onClick={onClose} role="dialog">
      <div
        className={styles.modalCard}
        onClick={(e) => e.stopPropagation()}
        aria-label={product.name}
      >
        <button
          className={styles.modalClose}
          onClick={onClose}
          aria-label="Закрыть"
        >
          ×
        </button>

        {/* Медиа: светлый фон + РАМКА вокруг фото/глифа (запрос владельца:
            «рамку на контейнер с фотографией»). Изображение следует за
            выбранным цветом; когда фото именно этого цвета нет — нейтральный
            силуэт и бейдж «Цвет: …» со свотчем (баг-репорт про фолбэк). */}
        <div className={styles.modalMedia}>
          <div className={styles.modalMediaFrame}>
            <SafeImage
              src={media.src}
              alt={product.name}
              className={styles.modalImage}
              fallback={
                <ProductGlyph
                  name={product.name}
                  colorHex={selectedColor?.colorHex ?? null}
                  size={180}
                  className={styles.modalGlyph}
                />
              }
            />
            {colorNeedsBadge && (
              <span className={styles.modalColorBadge}>
                <span
                  className={styles.modalColorBadgeDot}
                  style={{ background: selectedColor?.colorHex ?? "#ccc" }}
                  aria-hidden="true"
                />
                Цвет: {selectedColor?.colorName}
              </span>
            )}
          </div>
        </div>

        <div className={styles.modalBody}>
          <h2 className={styles.modalTitle}>{product.name}</h2>
          <p className={styles.modalDescription}>{product.description}</p>

          <div className={styles.modalPrice}>
            <span className={styles.modalPricePoints}>
              {formatPoints(product.points)}
            </span>
            {product.price ? (
              <span className={styles.modalPriceRubles}>
                розница ≈ {product.price.toLocaleString("ru-RU")} ₽
              </span>
            ) : null}
            {availability && (
              <span
                className={stock === 0 ? styles.outOfStock : styles.lowStock}
              >
                {availability}
              </span>
            )}
          </div>

          {hasColors && (
            <div className={styles.optionGroup}>
              <span className={styles.optionLabel}>Цвет</span>
              <div className={styles.colorChips}>
                {colors.map((c) => (
                  <button
                    key={c.colorId}
                    type="button"
                    className={`${styles.colorChip} ${
                      selectedColorId === c.colorId
                        ? styles.colorChipActive
                        : ""
                    }`}
                    onClick={() => setSelectedColorId(c.colorId)}
                    title={c.colorName}
                  >
                    <span
                      className={styles.colorChipDot}
                      style={{ background: c.colorHex ?? "#ccc" }}
                    />
                    <span>{c.colorName}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {hasRealSizes && (
            <div className={styles.optionGroup}>
              {/* Размер — единая модель: склад на варианте (цвет × размер),
                  чипы показывают наличие выбранного цвета и дизейблят
                  нулевые — без второй модели «пожелание». */}
              <span className={styles.optionLabel}>Размер</span>
              <div className={styles.sizeChips}>
                {sizesForColor.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    disabled={v.stock === 0}
                    className={`${styles.sizeChip} ${
                      selectedSizeId === v.sizeId ? styles.sizeChipActive : ""
                    } ${v.stock === 0 ? styles.sizeChipDisabled : ""}`}
                    onClick={() => setSelectedSizeId(v.sizeId)}
                    title={
                      v.stock === 0 ? "Нет в наличии" : `В наличии: ${v.stock}`
                    }
                  >
                    {v.sizeName}
                  </button>
                ))}
                <button
                  type="button"
                  className={styles.sizeTableButton}
                  onClick={onOpenSizeTable}
                >
                  Таблица размеров
                </button>
              </div>
            </div>
          )}

          {/* Покупка одной строкой: степпер (с честным лимитом остатка)
              + кнопка с ценой. */}
          <div className={styles.modalBuyRow}>
            <div className={styles.qtyStepper}>
              <button
                type="button"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1}
                aria-label="Уменьшить"
              >
                −
              </button>
              <span>{quantity}</span>
              <button
                type="button"
                onClick={() =>
                  setQuantity((q) => Math.min(Math.max(1, stock), q + 1))
                }
                disabled={quantity >= Math.max(1, stock)}
                aria-label="Увеличить"
              >
                +
              </button>
              {stock > 0 && stock <= 99 && (
                <span className={styles.qtyMax}>из {stock}</span>
              )}
            </div>
            <button
              type="button"
              className={`${styles.modalAddBtn} ${!canAdd ? styles.modalAddBtnDisabled : ""}`}
              onClick={handleAdd}
              disabled={!canAdd}
            >
              {canAdd
                ? `В корзину · ${formatPoints(product.points * quantity)}`
                : selectedVariant != null
                  ? "Нет в наличии"
                  : hasRealSizes
                    ? "Выберите размер"
                    : "Нет в наличии"}
            </button>
          </div>

          <div className={styles.modalPickup}>
            <span className={styles.modalPickupTitle}>Самовывоз</span>
            <p>
              Спортклуб ТПУ (пр. Ленина, 30) или ФОЦ (ул. Карпова, 4), Томск.
              Точка выбирается при оформлении заказа.
            </p>
          </div>

          {notEnough != null && notEnough > 0 && (
            <div className={styles.notEnough}>
              <span className={styles.notEnoughText}>
                Не хватает {formatPoints(notEnough)} — заказ можно оформить,
                когда баллы появятся
              </span>
              <Link to="/events" className={styles.earnLink}>
                Пойти на мероприятие и заработать баллы
              </Link>
            </div>
          )}

          <p className={styles.modalHint}>
            Размер и цвет можно изменить в корзине перед оформлением. Оплата —
            баллами клуба, списание — при подтверждении заказа.
          </p>
        </div>
      </div>
    </div>
  );
};

export default ProductModal;
