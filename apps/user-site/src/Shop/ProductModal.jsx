import { useState, useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import styles from "./ShopPage.module.css";
import SafeImage from "../components/ui/SafeImage";
import ProductGlyph from "./ProductGlyph";
import { resolveProductMedia } from "./productMedia";
import { apiRequest } from "../auth/apiClient";
import { formatPoints } from "../lib/plural";
import { isFocService, platinumUnit, discountPercentLabel } from "./discount";

/**
 * ProductModal — детальная карточка товара (аудит магазина, шаг 3:
 * «плотность и честность», двухколоновый скелет остаётся).
 *
 * Геометрия (CSS): ширина min(1060px, 94vw), сетка 46/54, мин-высота
 * ~520px, максимум 88vh, внутренний скролл — у правой колонки, строка
 * покупки липит к низу. Медиа — полный bleed: без внутренней белой
 * рамки, tint-фон категории, товар занимает 70–80 % площади.
 *
 * Честность содержимого:
 *   • селектор цвета — только при ≥ 2 цветах; один цвет — строка
 *     атрибута «Цвет: …» (селектор из одной опции не рисуем);
 *   • «осталось N» у степпера — ВСЕГДА (никаких «из 8»); потолок
 *     остатка, минус дизейблится на 1, подсказка при попытке превысить;
 *   • размеры с нулевым остатком — disabled + зачёркивание;
 *   • услуги ФОЦ — без степпера (qty = 1), как в корзине;
 *   • наличие — бейдж в углу медиа (≤ 3 янтарный, 0 — danger-пара);
 *   • «Самовывоз» — одна строка с раскрытием; актуальные точки
 *     грузятся из /shop/pickup-points (тот же источник, что корзина;
 *     ревью 24.12: из кода удалён устаревший хардкод «Спортклуб ТПУ,
 *     пр. Ленина, 30» — этой точки выдачи больше не существует);
 *   • сноска — одна строка «Размер и цвет можно поменять в корзине.»
 *     БЕЗ половины про оплату: списание происходит при оформлении
 *     (create-order), а не при подтверждении админом — про деньги
 *     говорят корзина и итог, не модалка (шаг 6);
 *   • скидка — только на строке цены ФОЦ (шаг 1): неплатина видит базу +
 *     чип-обещание, платина — зачёркнутую базу + итог + «применён»;
 *   • у CTA — тихая строка «ваш баланс N · после покупки M» (шаг 1).
 *
 * A11y: фокус-трап по Tab, Esc, блокировка скролла фона, возврат фокуса
 * на триггер (кнопку медиа карточки), role=dialog/aria-modal на карточке.
 * Мобильная шторка (≤768px): медиа ~38vh, липкая CTA — см. CSS.
 */
const ProductModal = ({
  product,
  initialColorId = null,
  userPoints,
  isPlatinum = false,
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
  // Шаг 3: селектор цвета — только при ≥ 2 цветах.
  const hasColorSelector = colors.length >= 2;
  // Услуги ФОЦ: qty = 1 без степпера (шаг 3; та же политика, что в корзине).
  const isFoc = isFocService(product);

  const sizes = useMemo(() => {
    // Уникальные размеры товара (в порядке sortOrder каталога).
    return [...new Map(variants.map((v) => [v.sizeId, v])).values()];
  }, [variants]);
  const hasRealSizes = sizes.some((v) => v.sizeCode !== "none");

  // Начальный цвет — с карточки (та же непрерывность выбора), иначе
  // первый цвет с остатком.
  const [selectedColorId, setSelectedColorId] = useState(() => {
    if (colors.length === 0) return null;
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
      (v) => (!colors.length || v.colorId === selectedColorId) && v.stock > 0,
    ) ?? null;
  const [selectedSizeId, setSelectedSizeId] = useState(
    !hasRealSizes && sizes.length === 1
      ? sizes[0].sizeId
      : initialVariant
        ? initialVariant.sizeId
        : null,
  );
  const [quantity, setQuantity] = useState(1);

  const cardRef = useRef(null);
  // Возврат фокуса (шаг 3): запоминаем триггер (кнопку медиа карточки),
  // возвращаем фокус на него при закрытии любым путём.
  const triggerRef = useRef(null);

  /* Точки выдачи (ревью 24.12): единственный источник правды — API
     /shop/pickup-points (его же читает корзина). null — грузим,
     [] — сеть/каталог недоступны (нейтральная строка без адресов,
     никаких захардкоженных «старых адресов»). */
  const [pickupPoints, setPickupPoints] = useState(null);

  useEffect(() => {
    let cancelled = false;
    apiRequest("/shop/pickup-points")
      .then((list) => {
        if (!cancelled) setPickupPoints(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setPickupPoints([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* Esc + фокус-трап + блокировка скролла фона. */
  useEffect(() => {
    triggerRef.current = document.activeElement ?? null;

    const focusablesIn = () =>
      Array.from(
        cardRef.current?.querySelectorAll(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const focusables = focusablesIn();
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement;
      if (e.shiftKey) {
        if (current === first || !focusables.includes(current)) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (current === last || !focusables.includes(current)) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";
    // Стартовый фокус — кнопка закрытия: первый контрол диалога.
    cardRef.current
      ?.querySelector(".modalClose")
      ?.focus({ preventScroll: true });

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      // Возврат фокуса на триггер (кнопку медиа карточки), если он жив.
      const trigger = triggerRef.current;
      if (trigger && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sizesForColor = useMemo(() => {
    const pool = colors.length
      ? variants.filter((v) => v.colorId === selectedColorId)
      : variants;
    return [...new Map(pool.map((v) => [v.sizeId, v])).values()];
  }, [variants, colors.length, selectedColorId]);

  const selectedVariant = useMemo(() => {
    const pool = colors.length
      ? variants.filter((v) => v.colorId === selectedColorId)
      : variants;
    // Точное совпадение размера: без выбора размера варианта нет.
    return pool.find((v) => v.sizeId === selectedSizeId) ?? null;
  }, [variants, colors.length, selectedColorId, selectedSizeId]);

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
  // Шаг 1: честная цена со скидкой платины на ФОЦ (превью; сервер решает).
  const focFinal = isFoc && isPlatinum ? platinumUnit(product.points) : null;
  const unitPrice = focFinal ?? product.points;
  const lineTotal = unitPrice * (isFoc ? 1 : quantity);
  const notEnough = userPoints != null ? lineTotal - userPoints : null;

  /* Медиа по выбранному цвету (шаг 3): фото варианта, если оно есть;
     мультицветный товар без фото — нейтральный силуэт + бейдж «Цвет: …»;
     один цвет/без цвета — фото каталога, при его отсутствии — глиф. */
  const media = useMemo(
    () => resolveProductMedia(product, selectedColorId),
    [product, selectedColorId],
  );
  const colorNeedsBadge =
    colors.length > 1 && selectedColor != null && !media.dedicated;

  const canAdd =
    selectedVariant != null &&
    stock > 0 &&
    (!hasRealSizes || selectedSizeId != null);

  const handleAdd = () => {
    if (!canAdd || !selectedVariant) return;
    onAdd(product, selectedVariant, isFoc ? 1 : Math.min(quantity, stock));
    onClose();
  };

  /* Наличие — бейдж в углу медиа (шаг 2/3): только новости. */
  const availability = !selectedVariant
    ? null
    : stock > 0 && stock <= 3
      ? `Осталось ${stock}`
      : stock === 0
        ? "Нет в наличии"
        : null;

  /* Тихая строка у CTA (шаг 1): «ваш баланс N · после покупки M».
     Когда баллов не хватает, говорит блок «Не хватает» — без дубля. */
  const quietBalance =
    userPoints != null && notEnough != null && notEnough <= 0
      ? { before: userPoints, after: userPoints - lineTotal }
      : null;

  const maxQty = Math.max(1, stock);

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div
        className={styles.modalCard}
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        onClick={(e) => e.stopPropagation()}
        tabIndex={-1}
      >
        <button
          className={styles.modalClose}
          onClick={onClose}
          aria-label="Закрыть"
        >
          ×
        </button>

        {/* Медиа: полный bleed без внутренней рамки (шаг 3), tint-фон
            категории, товар 70–80 % площади. Изображение следует за
            выбранным цветом; бейдж «Цвет: …» — когда фото именно этого
            цвета нет. Наличие — бейдж в углу (янтарный ≤ 3 / красный 0). */}
        <div
          className={styles.modalMedia}
          data-category={product.categoryName ?? "other"}
        >
          <SafeImage
            src={media.src}
            alt={product.name}
            className={styles.modalImage}
            fallback={
              <ProductGlyph
                name={product.name}
                colorHex={selectedColor?.colorHex ?? null}
                size={190}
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
          {availability && (
            <span
              className={`${styles.stockBadge} ${
                stock === 0 ? styles.stockBadgeOut : styles.stockBadgeLow
              }`}
            >
              {availability}
            </span>
          )}
        </div>

        <div className={styles.modalBody}>
          <h2 className={styles.modalTitle}>{product.name}</h2>
          <p className={styles.modalDescription}>{product.description}</p>

          {/* Цена (шаг 1/шаг 3): скидка — только на строке цены ФОЦ. */}
          <div className={styles.modalPrice}>
            {focFinal != null ? (
              <>
                <span className={styles.modalPriceStruck}>
                  {formatPoints(product.points)}
                </span>
                <span className={styles.modalPricePoints}>
                  {formatPoints(focFinal)}
                </span>
                <span className={styles.discountChipApplied}>
                  {discountPercentLabel()} применён
                </span>
              </>
            ) : (
              <>
                <span className={styles.modalPricePoints}>
                  {formatPoints(product.points)}
                </span>
                {isFoc && (
                  <span className={styles.discountChipPromise}>
                    {discountPercentLabel()} для Платинового льва
                  </span>
                )}
              </>
            )}
            {product.price ? (
              <span className={styles.modalPriceRubles}>
                розница ≈ {product.price.toLocaleString("ru-RU")} ₽
              </span>
            ) : null}
          </div>

          {/* Один цвет — строка атрибута, НЕ селектор (шаг 3). */}
          {colors.length === 1 && (
            <div className={styles.optionGroup}>
              <span className={styles.optionLabel}>Цвет</span>
              <p className={styles.optionPlain}>
                <span
                  className={styles.variantColorDot}
                  style={{ background: colors[0].colorHex ?? "#ccc" }}
                  aria-hidden="true"
                />
                {colors[0].colorName}
              </p>
            </div>
          )}

          {hasColorSelector && (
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
                  чипы дизейблят и зачёркивают нулевые. */}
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
                      v.stock === 0 ? "Нет в наличии" : `Осталось ${v.stock}`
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

          {/* Покупка (шаг 2/шаг 3): степпер с честным потолком остатка и
              «осталось N» всегда (никаких «из 8»). Услуги — без степпера.
              Строка липнет к низу (CSS); тихая строка баланса — у CTA. */}
          <div className={styles.modalBuyRow}>
            <div className={styles.modalBuyControls}>
              {!isFoc && (
                <div className={styles.qtyStepper}>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    disabled={quantity <= 1}
                    aria-label="Уменьшить количество"
                    title={quantity <= 1 ? "Минимум — 1" : undefined}
                  >
                    −
                  </button>
                  <span>{quantity}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity((q) => Math.min(Math.max(1, stock), q + 1))
                    }
                    disabled={quantity >= maxQty}
                    aria-label="Увеличить количество"
                    title={
                      quantity >= maxQty
                        ? `Осталось ${stock} — больше нет`
                        : undefined
                    }
                  >
                    +
                  </button>
                  <span className={styles.qtyMax}>осталось {stock}</span>
                </div>
              )}
              <button
                type="button"
                className={`${styles.modalAddBtn} ${!canAdd ? styles.modalAddBtnDisabled : ""}`}
                onClick={handleAdd}
                disabled={!canAdd}
              >
                {canAdd
                  ? `В корзину · ${formatPoints(lineTotal)}`
                  : selectedVariant != null
                    ? "Нет в наличии"
                    : hasRealSizes
                      ? "Выберите размер"
                      : "Нет в наличии"}
              </button>
            </div>

            {/* Тихая строка у CTA (шаг 1): баланс — где происходит действие. */}
            {quietBalance && (
              <p className={styles.quietBalance}>
                Ваш баланс: {formatPoints(quietBalance.before)} · после покупки:{" "}
                {formatPoints(quietBalance.after)}
              </p>
            )}
          </div>

          {/* Самовывоз (шаг 3): одна строка с раскрытием; список — из
              /shop/pickup-points (не хардкод: адреса меняются
              администратором, витрина не должна отставать от жизни). */}
          <details className={styles.modalPickup}>
            <summary>Самовывоз — точка выбирается при оформлении</summary>
            {pickupPoints == null ? (
              <p>Загружаем точки выдачи…</p>
            ) : pickupPoints.length > 0 ? (
              <ul className={styles.pickupList}>
                {pickupPoints.map((p) => (
                  <li key={p.id} className={styles.pickupPoint}>
                    <span className={styles.pickupName}>{p.name}</span>
                    <span className={styles.pickupAddress}>{p.address}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p>Список точек выдачи откроется при оформлении заказа</p>
            )}
          </details>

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

          {/* Сноска (шаг 3/шаг 6): одна строка, БЕЗ половины про оплату.
              Списание происходит при оформлении (об этом говорят корзина
              и итог), а не при подтверждении админом. */}
          <p className={styles.modalHint}>
            Размер и цвет можно поменять в корзине.
          </p>
        </div>
      </div>
    </div>
  );
};

export default ProductModal;
