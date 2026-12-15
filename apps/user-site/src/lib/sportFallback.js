/**
 * sportFallback — Р3 (F-130, D2): фолбэк-оформление событий без обложки.
 *
 * Бэкенд отдаёт событие с coverUrl; если обложки нет (coverKey NULL),
 * карточка/страница рисуют фолбэк: иконка вида спорта на его фирменном
 * цвете (Sport.icon + Sport.color из справочника). Виды спорта из сида:
 * volleyball, football, football_3x3, basketball_5x5, basketball_3x3,
 * table_tennis, ski, run, swimming, ofp.
 *
 * Иконки — общие ассеты ленты (Favorite/assets), дефолт — лев-герб.
 */
import volleyball from "../Favorite/assets/volleyball.png";
import football from "../Favorite/assets/football.png";
import streetball from "../Favorite/assets/streetball.png";
import tennis from "../Favorite/assets/tennis.png";
import ski from "../Favorite/assets/ski.png";
import swimming from "../Favorite/assets/swimming.png";
import athletics from "../Favorite/assets/athletics.png";
import chess from "../Favorite/assets/chess.png";

/** код вида спорта → иконка-картинка. */
const SPORT_ICONS = {
  volleyball,
  football,
  football_3x3: football,
  basketball_5x5: streetball,
  basketball_3x3: streetball,
  table_tennis: tennis,
  tennis,
  ski,
  run: athletics,
  swimming,
  ofp: athletics,
  athletics,
  chess,
};

/** Дефолтный фолбэк: герб клуба на тёмно-синем (цвет бренда). */
const DEFAULT_COLOR = "#003465";

/**
 * Иконка вида спорта (по коду). Ассеты PNG — единственный источник,
 * свободный ввод на фронте не предусмотрен.
 */
export const sportIcon = (sport) =>
  SPORT_ICONS[sport?.code] ?? null;

/**
 * Цвет фолбэк-обложки: цвет вида спорта из справочника, иначе брендовый.
 */
export const sportColor = (sport) =>
  sport?.color && /^#[0-9a-fA-F]{3,8}$/.test(sport.color)
    ? sport.color
    : DEFAULT_COLOR;

/**
 * Полный фолбэк для обложки события: если есть coverUrl — это и есть
 * обложка; иначе — { icon, color, name } вида спорта.
 * Возвращает { type: "image" | "fallback", ... }.
 */
export const eventCover = (event) => {
  if (event?.coverUrl) {
    return { type: "image", url: event.coverUrl };
  }
  const sport = event?.sport;
  return {
    type: "fallback",
    icon: sportIcon(sport),
    color: sportColor(sport),
    name: sport?.name ?? null,
  };
};
