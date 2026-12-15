import { imageUrl } from "../config";

/**
 * Аудит магазина (P0): «изображение следует за выбранным SKU» + баг-репорт
 * «нет фото для выбранного цвета».
 *
 * Правило витрины и модалки:
 *   1. если у варианта есть собственное `image` (будущее расширение схемы —
 *      фото по цвету) — показываем его: это честное фото ИМЕННО выбранного
 *      цвета;
 *   2. у товара НЕСКОЛЬКО цветов единственного «правильного» фото нет:
 *      фото одного цвета врёт для остальных, поэтому медиа-зона показывает
 *      НЕЙТРАЛЬНЫЙ силуэт товара, а выбранный цвет называют чипы/бейдж
 *      (ProductModal рисует бейдж «Цвет: …» с точкой-свотчем, ProductGlyph
 *      дополнительно заливается цветом). Реальные фото вернутся вместе со
 *      съёмками по цветам;
 *   3. товар без выбора цвета — фото из каталога (или глиф при 404).
 *
 * Формы ответа:
 *   mediaForColor(product, colorId) → строка src для SafeImage
 *   (пустая строка → SafeImage рисует fallback-глиф).
 *
 *   resolveProductMedia(product, colorId) → {
 *     src,        // строка: фото или "" (тогда фолбэк-глиф)
 *     dedicated,  // true — показанное фото отвечает именно выбранному
 *                 // цвету (фото варианта или единственный цвет товара);
 *                 // false — нейтральный силуэт/нейтральная заглушка,
 *                 // цвет обязана назвать подпись рядом (бейдж в модалке)
 *   }
 */
export const resolveProductMedia = (product, colorId) => {
  const variants = product?.variants ?? [];

  // 1. Фото на варианте (появится в схеме позже) — высший приоритет.
  const withImage =
    colorId != null && variants.find((v) => v.colorId === colorId && v.image);
  if (withImage?.image) {
    return { src: imageUrl(withImage.image), dedicated: true };
  }

  // Уникальные цвета товара.
  const colorIds = [...new Set(variants.map((v) => v.colorId).filter(Boolean))];

  // 2. Мультицветный товар → нейтральный силуэт (не чужое фото!).
  if (colorIds.length > 1) return { src: "", dedicated: false };

  // 3. Один цвет (или без цвета) → фото каталога: оно честно представляет
  //    товар; если и его нет (null в сиде до съёмки) — нейтральный глиф.
  const src = imageUrl(product?.image);
  return { src, dedicated: Boolean(src) };
};

/* Строковая форма для витрины (карточки каталога). */
export const mediaForColor = (product, colorId) =>
  resolveProductMedia(product, colorId).src;
