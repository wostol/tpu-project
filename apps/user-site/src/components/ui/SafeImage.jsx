import { useState } from "react";

/**
 * Картинка с фолбэком: 404 или пустой src → плейсхолдер вместо битой
 * иконки. Повторных запросов не создаёт.
 *
 * Аудит магазина (§4): буквы-фолбэк («П», «А»…) читались как баг, поэтому
 * в контекстах витрины через prop `fallback` передаётся глиф класса
 * товара (ProductGlyph). Без пропа сохраняется старое поведение —
 * заглушка с первой буквой (для не-магазинных картинок).
 */
export default function SafeImage({
  src,
  alt = "",
  className = "",
  style,
  fallback = null,
}) {
  const [failed, setFailed] = useState(false);

  // сброс состояния при смене src
  const [prevSrc, setPrevSrc] = useState(src);
  if (src !== prevSrc) {
    setPrevSrc(src);
    setFailed(false);
  }

  if (!src || failed) {
    return (
      <div
        className={className}
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: "100%",
          height: "100%",
          ...style,
        }}
        role="img"
        aria-label={alt}
        title={alt}
      >
        {fallback ||
          (alt ? (
            <span
              style={{
                color: "#8a94a6",
                fontWeight: 700,
                fontSize: 28,
                userSelect: "none",
              }}
            >
              {alt[0].toUpperCase()}
            </span>
          ) : null)}
      </div>
    );
  }

  return (
    <img
      className={className}
      style={style}
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}
