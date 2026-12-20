import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

/**
 * Фундамент тем (DESIGN.md §2, §7, §12).
 *
 * Три независимые оси на <html>:
 *   data-theme    = light | dark
 *   data-contrast = normal | high   — режим для слабовидящих
 *   data-font     = normal | large  — крупный текст
 *
 * Выбор сохраняется в localStorage и применяется до первого рендера
 * (инлайн-скрипт в index.html), поэтому вспышки светлой темы нет.
 * Режим "system" следует prefers-color-scheme и обновляется на лету.
 */

const STORAGE_KEY = "tpu-theme";
const THEME_ATTR = "data-theme";
const CONTRAST_ATTR = "data-contrast";
const FONT_ATTR = "data-font";

const THEME_OPTIONS = ["light", "dark", "system"];
const CONTRAST_OPTIONS = ["normal", "high"];
const FONT_OPTIONS = ["normal", "large"];

const DEFAULT_PREFS = { theme: "system", contrast: "normal", font: "normal" };

const ThemeContext = createContext(null);

const isBrowser = typeof window !== "undefined";

const clamp = (value, allowed, fallback) =>
  allowed.includes(value) ? value : fallback;

const readStoredPrefs = () => {
  if (!isBrowser) return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    return {
      theme: clamp(parsed?.theme, THEME_OPTIONS, DEFAULT_PREFS.theme),
      contrast: clamp(parsed?.contrast, CONTRAST_OPTIONS, DEFAULT_PREFS.contrast),
      font: clamp(parsed?.font, FONT_OPTIONS, DEFAULT_PREFS.font),
    };
  } catch {
    return DEFAULT_PREFS;
  }
};

const systemTheme = () =>
  isBrowser && window.matchMedia?.("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";

const resolveTheme = (theme) => (theme === "system" ? systemTheme() : theme);

/** Применяет выбор к <html> и meta theme-color. Чистая функция DOM. */
export const applyThemeToDocument = ({ theme, contrast, font }) => {
  if (!isBrowser) return "light";
  const resolved = resolveTheme(theme);
  const root = document.documentElement;
  root.setAttribute(THEME_ATTR, resolved);
  root.setAttribute(CONTRAST_ATTR, contrast);
  root.setAttribute(FONT_ATTR, font);
  root.style.colorScheme = resolved;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute(
      "content",
      resolved === "dark" ? "#0b1219" : "#fbfcfb",
    );
  }
  return resolved;
};

export const ThemeProvider = ({ children }) => {
  const [prefs, setPrefs] = useState(readStoredPrefs);
  const [systemResolved, setSystemResolved] = useState(() => systemTheme());

  const { theme, contrast, font } = prefs;
  const resolvedTheme = theme === "system" ? systemResolved : theme;

  // Применяем тему при каждом изменении выбора.
  useEffect(() => {
    applyThemeToDocument({ theme, contrast, font });
  }, [theme, contrast, font]);

  // Следим за системной темой, пока выбран режим «как в системе».
  useEffect(() => {
    if (theme !== "system" || !isBrowser || !window.matchMedia) return undefined;
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => setSystemResolved(mql.matches ? "dark" : "light");
    setSystemResolved(mql.matches ? "dark" : "light");
    mql.addEventListener("change", onChange);
    return () => mql.removeEventListener("change", onChange);
  }, [theme]);

  // Синхронизация между вкладками.
  useEffect(() => {
    if (!isBrowser) return undefined;
    const onStorage = (event) => {
      if (event.key !== STORAGE_KEY) return;
      setPrefs(readStoredPrefs());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const update = useCallback((patch) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* приватный режим — живём без персистенции */
      }
      return next;
    });
  }, []);

  const setTheme = useCallback((value) => update({ theme: value }), [update]);
  const setContrast = useCallback(
    (value) => update({ contrast: value }),
    [update],
  );
  const setFont = useCallback((value) => update({ font: value }), [update]);
  const reset = useCallback(() => {
    setPrefs(DEFAULT_PREFS);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  }, []);

  const value = useMemo(
    () => ({
      theme,
      contrast,
      font,
      resolvedTheme,
      systemTheme: systemResolved,
      setTheme,
      setContrast,
      setFont,
      reset,
    }),
    [
      theme,
      contrast,
      font,
      resolvedTheme,
      systemResolved,
      setTheme,
      setContrast,
      setFont,
      reset,
    ],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside <ThemeProvider>");
  }
  return ctx;
};

export const THEME_CONSTANTS = {
  STORAGE_KEY,
  THEME_OPTIONS,
  CONTRAST_OPTIONS,
  FONT_OPTIONS,
  DEFAULT_PREFS,
};
