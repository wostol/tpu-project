/**
 * DomainEvent — базовый класс доменных событий (B-024).
 *
 * Чистый домен: НЕ зависит от NestJS/Prisma. Событие — просто факт,
 * который уже произошёл в домене. Публикацией занимается инфраструктура
 * (nest-event-bus.adapter.ts), обработчики живут в application/handlers.
 *
 * instanceof-проверки в обработчиках работают благодаря общему базовому классу.
 */
export abstract class DomainEvent {
  /** Момент возникновения (в домене, не в БД). */
  readonly occurredOn: Date;

  constructor() {
    this.occurredOn = new Date();
  }
}
