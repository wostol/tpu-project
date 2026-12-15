import { imageUrl } from "../config";

/**
 * Аудит магазина (P0): «изображение следует за выбранным SKU».
 *
 * Правило витрины и модалки:
 *   1. если у варианта есть собственное `image` (будущее расширение схемы —
 *      фото по цвету) — показываем его;
 *   2. у товара НЕСКОЛЬКО цветов единственного «правильного» фото нет:
 *      фото одного цвета врёт для остальных, поэтому медиа-зона показывает
 *      силуэт товара, залитый выбранным цветом (ProductGlyph.colorHex);
 *      реальные фото вернутся вместе со съёмками по цветам;
 *   3. товар без выбора цвета — фото из каталога (или глиф при 404).
 *
 * Возвращает src для SafeImage: пустая строка → SafeImage рисует fallback
 * (глиф в выбранном цвете).
 */
export const mediaForColor = (product, colorId) => {
  const variants = product?.variants ?? [];

  // 1. Фото на варианте (появится в схеме позже) — высший приоритет.
  const withImage =
    colorId != null && variants.find((v) => v.colorId === colorId && v.image);
  if (withImage?.image) return imageUrl(withImage.image);

  // Уникальные цвета товара.
  const colorIds = [...new Set(variants.map((v) => v.colorId).filter(Boolean))];

  // 2. Мультицветный товар → силуэт в выбранном цвете.
  if (colorIds.length > 1) return "";

  // 3. Один цвет (или без цвета) → фото каталога.
  return imageUrl(product?.image);
};
