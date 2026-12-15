/**
 * Русская плюрализация слова «балл» (1 балл / 2 балла / 5 баллов).
 * Общая для магазина, корзины и страницы заказа.
 */
export const pluralizePoints = (n) => {
  const abs = Math.abs(n);
  const m10 = abs % 10;
  const m100 = abs % 100;
  if (m100 >= 11 && m100 <= 14) return "баллов";
  if (m10 === 1) return "балл";
  if (m10 >= 2 && m10 <= 4) return "балла";
  return "баллов";
};

/** «1 100 баллов» — число с пробелом-разделителем + правильная форма. */
export const formatPoints = (n) =>
  `${Number(n ?? 0).toLocaleString("ru-RU")} ${pluralizePoints(n)}`;

/** 1 товар / 2 товара / 5 товаров. */
export const pluralizeGoods = (n) => {
  const abs = Math.abs(n);
  const m10 = abs % 10;
  const m100 = abs % 100;
  if (m100 >= 11 && m100 <= 14) return "товаров";
  if (m10 === 1) return "товар";
  if (m10 >= 2 && m10 <= 4) return "товара";
  return "товаров";
};
