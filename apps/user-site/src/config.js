// Единый источник правды для базовых URL.
const api = import.meta.env.VITE_API_URL ?? "/api";

export const API_BASE_URL = api;
export const STATIC_BASE_URL = api.replace(/\/api$/, "");
export const BASE_URL = import.meta.env.BASE_URL ?? "/";

// F-011 (фаза 5): data:-URL запрещены. Раньше путь, начинающийся с "data:",
// пропускался как есть — это открывает вектор SVG-in-img (и ломает CSP
// img-src, когда она появится). Разрешены только явные http(s) и
// относительные пути через STATIC_BASE_URL.
export const imageUrl = (path) => {
  if (!path || typeof path !== "string") return "";
  if (path.startsWith("https://") || path.startsWith("http://")) return path;
  if (path.startsWith("/")) return `${STATIC_BASE_URL}${path}`;
  // data:, blob:, javascript: и прочее — не пропускаем.
  return "";
};

/**
 * F-012 (фаза 5, P0): защита от open redirect.
 * returnUrl из sessionStorage записывается самим приложением, но хранилище
 * доступно и из консоли, и из скомпрометированного скрипта. Навигация по
 * `navigate(returnUrl)` без проверки позволяла подставить `//evil.com`
 * (протокол-относительный URL = внешний сайт).
 *
 * Разрешены только локальные пути: начинается с "/", но не с "//".
 */
export const safeReturnUrl = (url, fallback = "/profile") => {
  if (typeof url !== "string") return fallback;
  const trimmed = url.trim();
  if (
    trimmed.startsWith("/") &&
    !trimmed.startsWith("//") &&
    !trimmed.startsWith("/\\")
  ) {
    return trimmed;
  }
  return fallback;
};
