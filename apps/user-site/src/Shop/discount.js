/**
 * Скидка «Платинового льва» — только услуги ФОЦ (B-021, ТЗ FA.02.01).
 *
 * Зеркало серверного правила из create-order.use-case: по строке ФОЦ
 * unit = max(0, round(points × (1 − 10 %))). Финальное решение всегда
 * остаётся за сервером на checkout — здесь только превью для честной
 * цены на карточке/в модалке/в строке корзины (аудит магазина, §0:
 * скидка — свойство конкретной цены конкретного товара, не кошелька).
 *
 * Один источник для ShopPage / ProductModal / CartPage — раньше константа
 * 10 % и проверка уровня дублировались в каждом файле.
 */

export const FOC_SERVICES_CATEGORY = "foc_services";
export const PLATINUM_LEVEL_CODE = "platinum";
export const FOC_DISCOUNT_PERCENT = 10;

export const isFocService = (product) =>
  product?.categoryName === FOC_SERVICES_CATEGORY;

export const isPlatinumLevel = (profile) =>
  profile?.level?.code === PLATINUM_LEVEL_CODE;

/** Цена за единицу с применённой скидкой (превью; сервер решает на checkout). */
export const platinumUnit = (points) =>
  Math.max(0, Math.round(points * (1 - FOC_DISCOUNT_PERCENT / 100)));

/** Текст чипа со знаком процента («−10 % …»). */
export const discountPercentLabel = () =>
  `−${FOC_DISCOUNT_PERCENT} %`;
