// src/lib/logger.js
// F-014 (фаза 5, безопасность): в проде консоль молчит.
// console.log/warn по всему коду содержали email, статусы авторизации,
// пути returnUrl — всё это утекало в DevTools у пользователя.
// Теперь: log/warn только в dev (import.meta.env.DEV), error — всегда
// (ошибки нужны для диагностики), но без ПДн в сообщениях.
const IS_DEV = import.meta.env.DEV;

export const log = IS_DEV ? console.log.bind(console) : () => {};
export const warn = IS_DEV ? console.warn.bind(console) : () => {};
// Ошибки оставляем всегда: это не ПДн, а факт падения.
export const error = console.error.bind(console);

export default { log, warn, error };
