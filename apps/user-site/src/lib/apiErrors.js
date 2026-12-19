/**
 * apiErrors — словарь человекочитаемых ошибок API (аудит A6).
 *
 * Сырой err.message пользователю не показывается: «Network Error»,
 * обрывки HTML от прокси или стектрейс ничего не говорят студенту.
 * Каждый сетевой/HTTP-сценарий получает свой короткий текст и,
 * где уместно, кнопку повторной попытки на стороне компонента.
 *
 * Осмысленные русскоязычные сообщения бэкенда (например, «вы уже
 * записаны на это мероприятие») проходят насквозь без искажения.
 */

const NETWORK_TEXT =
  "Нет соединения с сервером. Проверьте интернет и попробуйте снова.";

const STATUS_TEXTS = {
  400: "Запрос не может быть выполнен. Проверьте данные и попробуйте ещё раз.",
  401: "Нужно войти в систему, чтобы продолжить.",
  403: "Действие недоступно для вашей роли.",
  404: "Запрошенная информация не найдена.",
  409: "Действие уже выполнено ранее — обновите страницу.",
  422: "Проверьте правильность заполненных данных.",
  429: "Слишком много запросов. Подождите немного и попробуйте снова.",
  500: "Сервер временно недоступен. Попробуйте позже.",
  502: "Сервер временно недоступен. Попробуйте через пару минут.",
  503: "Сервер на техническом перерыве. Попробуйте позже.",
  504: "Сервер не успел ответить. Попробуйте снова.",
};

const isHtml = (text) => /^<(!doctype|html)/i.test(String(text).trim());

/**
 * Переводит ошибку API в короткий русский текст для интерфейса.
 *
 * @param {unknown} err ошибка из apiRequest (Error, ответ бэкенда, строка)
 * @param {string} fallback текст по умолчанию, если распознать не удалось
 * @returns {string}
 */
export const friendlyError = (
  err,
  fallback = "Что-то пошло не так. Попробуйте ещё раз.",
) => {
  if (!err) return fallback;

  if (typeof err === "string") {
    if (isHtml(err)) return STATUS_TEXTS[500];
    // Русский текст от бэкенда — показываем как есть.
    if (/[А-Яа-яЁё]/.test(err) && err.length <= 300) return err;
    return fallback;
  }

  const status = err.status ?? err.response?.status ?? err.statusCode;
  if (status && STATUS_TEXTS[status]) return STATUS_TEXTS[status];

  const message = err.message ?? "";

  if (/network error|failed to fetch|load failed/i.test(message))
    return NETWORK_TEXT;
  if (/timeout|aborted|timeouterror/i.test(message))
    return "Ответ сервера не дождался. Попробуйте снова.";
  if (isHtml(message)) return STATUS_TEXTS[500];

  // Осмысленное сообщение бэкенда на русском — насквозь.
  if (/[А-Яа-яЁё]/.test(message) && message.length <= 300) return message;

  return fallback;
};
