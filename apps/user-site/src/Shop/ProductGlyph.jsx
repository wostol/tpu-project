import React from "react";

/**
 * ProductGlyph — детерминированный глиф класса товара (аудит магазина, §4).
 *
 * Проблема: у товаров без фото (или при 404) SafeImage рисовал ПЕРВУЮ БУКВУ
 * названия («П», «А», «Б») крупным белым текстом на синем градиенте — это
 * читалось как баг «не доделали». Замена: узнаваемый силуэт класса товара
 * (кружка / бутылка / кепка / фуфайка / сертификат…), выбор глифа — по
 * ключевым словам названия. Один товар → один и тот же глиф всегда
 * (детерминированность: без рандома и без «буквы как попало»).
 *
 * Медиа-фон карточки теперь светлый (#F4F7FB), поэтому глиф рисуется
 * брендовым тёмно-синим currentColor; для одежды дополнительно принимаем
 * colorHex выбранного цвета — силуэт заливается им, и «футболка белая»
 * отличается от «футболка чёрная» даже без фото.
 *
 * Стиль: stroke 1.4, скругления — в одной линейной манере с иконками шапки.
 */

const GLYPHS = {
  tshirt: (colorHex) => (
    <>
      <path
        d="M7 3 2.5 6.8 4.7 10 7 8.6V20a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8.6l2.3 1.4 2.2-3.2L17 3c-.8 1.8-2.6 3-5 3s-4.2-1.2-5-3Z"
        fill={colorHex || "currentColor"}
        fillOpacity={colorHex ? 1 : 0.14}
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
    </>
  ),
  hoodie: (colorHex) => (
    <>
      <path
        d="M8.5 3 3 6.8 5.2 10l1.8-1.1V20a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V8.9L18.8 10 21 6.8 15.5 3c-.6 1.7-1.9 3-3.5 3s-2.9-1.3-3.5-3Z"
        fill={colorHex || "currentColor"}
        fillOpacity={colorHex ? 1 : 0.14}
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      {/* Капюшон: высокий воротник над плечами + шнурки — отличает
          силуэт от футболки формой, а не только заливкой. */}
      <path
        d="M9.2 3.4c.5 1.5 1.5 2.4 2.8 2.4s2.3-.9 2.8-2.4c1.3.6 2.1 1.8 2.1 3.1v.9H7.1v-.9c0-1.3.8-2.5 2.1-3.1Z"
        fill="currentColor"
        fillOpacity={0.14}
        stroke="currentColor"
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
      <path
        d="M10.7 7.4v2.6M13.3 7.4v2.6"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.1}
        strokeLinecap="round"
      />
      <path
        d="M9.5 15h5v3.5h-5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
    </>
  ),
  cap: () => (
    <>
      {/* Вид сбоку: купол + козырёк, выступающий вправо — ключевой
          признак бейсболки (проверен на сравнении вариантов). */}
      <path
        d="M4.5 14.6a7.4 7.4 0 0 1 14.8 0v.4H4.5Z"
        fill="currentColor"
        fillOpacity={0.14}
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <path
        d="M10.8 15h9.4c.8 0 1.4.75 1.2 1.5l-.55 1.8c-.2.65-.8 1.1-1.5 1.1H8.9c-.55 0-1-.45-1-1v-2.4c0-.55.45-1 1-1Z"
        fill="currentColor"
        fillOpacity={0.14}
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <circle cx="12" cy="7.2" r="1" fill="currentColor" />
    </>
  ),
  mug: () => (
    <>
      <rect
        x="5"
        y="7"
        width="11"
        height="12"
        rx="2"
        fill="currentColor"
        fillOpacity={0.14}
        stroke="currentColor"
        strokeWidth={1.2}
      />
      <path
        d="M16 9.5h1.4a2.6 2.6 0 0 1 0 5.2H16"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinecap="round"
      />
      <path
        d="M8.7 4.5c0-.9.5-.9.5-1.8M11.6 4.5c0-.9.5-.9.5-1.8"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.1}
        strokeLinecap="round"
      />
    </>
  ),
  bottle: () => (
    <>
      <rect x="9.6" y="1.6" width="4.8" height="2" rx="0.7" fill="currentColor" />
      <path
        d="M10 3.6h4V6c0 .9.4 1.7 1.1 2.2l.4.3c1 .8 1.5 2 1.5 3.2V19a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2v-7.3c0-1.2.6-2.4 1.5-3.2l.4-.3c.7-.5 1.1-1.3 1.1-2.2V3.6Z"
        fill="currentColor"
        fillOpacity={0.14}
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <path
        d="M9.2 11.5h5.6"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinecap="round"
      />
    </>
  ),
  towel: () => (
    <>
      {/* Рельса-штанга шире полотна + линия сгиба сверху: читается как
          полотенце, перекинутое через перекладину. */}
      <path
        d="M1.5 4h21"
        stroke="currentColor"
        strokeWidth={1.4}
        strokeLinecap="round"
      />
      <path
        d="M6.5 4v13.2A1.8 1.8 0 0 0 8.3 19h7.4a1.8 1.8 0 0 0 1.8-1.8V4"
        fill="currentColor"
        fillOpacity={0.14}
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <path
        d="M6.5 6.4h11"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.1}
        strokeLinecap="round"
      />
      <path
        d="M9.4 10h5.2M9.4 13h5.2"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.1}
        strokeLinecap="round"
      />
    </>
  ),
  certificate: () => (
    <>
      <rect
        x="4"
        y="5"
        width="16"
        height="14"
        rx="2"
        fill="currentColor"
        fillOpacity={0.14}
        stroke="currentColor"
        strokeWidth={1.2}
      />
      <path
        d="M7.5 9.5h5M7.5 12.2h6.5"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinecap="round"
      />
      <circle
        cx="16"
        cy="15.6"
        r="2.3"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
      />
      <path
        d="M14.4 17.4l-.9 2.4 2.5-.9 2.5.9-.9-2.4"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.1}
        strokeLinejoin="round"
      />
    </>
  ),
  pen: () => (
    <>
      <path
        d="M4 20l1-4L16.5 4.5a2.12 2.12 0 0 1 3 3L8 19l-4 1Z"
        fill="currentColor"
        fillOpacity={0.14}
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <path
        d="M14.6 6.4l3 3"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinecap="round"
      />
    </>
  ),
  bag: () => (
    <>
      <path
        d="M6 8h12l1 13H5L6 8Z"
        fill="currentColor"
        fillOpacity={0.14}
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      <path
        d="M9 11V6a3 3 0 0 1 6 0v5"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        strokeLinecap="round"
      />
    </>
  ),
  box: () => (
    <>
      <rect
        x="4.5"
        y="7"
        width="15"
        height="13"
        rx="1.8"
        fill="currentColor"
        fillOpacity={0.14}
        stroke="currentColor"
        strokeWidth={1.2}
      />
      <path
        d="M4.5 11.5h15"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
      />
      <path
        d="M10.5 11.5V20"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.1}
      />
    </>
  ),
};

/* Ключевое слово названия → класс. Порядок важен: сначала частные случаи. */
const GLYPH_RULES = [
  ["футболк", "tshirt"],
  ["худи", "hoodie"],
  ["толстовк", "hoodie"],
  ["свитшот", "hoodie"],
  ["фуфайк", "hoodie"],
  ["кепк", "cap"],
  ["бейсболк", "cap"],
  ["кружк", "mug"],
  ["чашк", "mug"],
  ["бутылк", "bottle"],
  ["термос", "bottle"],
  ["полотенц", "towel"],
  ["абонемент", "certificate"],
  ["сертификат", "certificate"],
  ["услуг", "certificate"],
  ["бассейн", "certificate"],
  ["тренаж", "certificate"],
  ["зал", "certificate"],
  ["ручк", "pen"],
  ["сумк", "bag"],
];

/**
 * Определяет глиф по названию товара. Названия каталога стабильны
 * (справочник), поэтому соответствие детерминировано.
 */
export const glyphForName = (name) => {
  const n = String(name || "").toLowerCase();
  for (const [kw, glyph] of GLYPH_RULES) {
    if (n.includes(kw)) return glyph;
  }
  return "box";
};

const ProductGlyph = ({ name, colorHex = null, size = 120, className = "" }) => {
  const glyph = glyphForName(name);
  const Glyph = GLYPHS[glyph] || GLYPHS.box;
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role="img"
      aria-label={name || "товар"}
      focusable="false"
    >
      {Glyph(colorHex)}
    </svg>
  );
};

export default ProductGlyph;
