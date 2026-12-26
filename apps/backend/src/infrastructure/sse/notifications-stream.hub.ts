import { Injectable, Logger } from "@nestjs/common";
import type { NotificationRow } from "../../application/ports/repositories/notifications.repository.port";

/**
 * NotificationsStreamHub — in-process шина «новое уведомление → открытые
 * SSE-потоки пользователя» (B-024: доставляем событие фронту без опроса).
 *
 * Как это работает:
 *   • GET /api/notifications/stream (Sse-эндпоинт контроллера) на каждое
 *     соединение подписывается в хабе под userId из JWT;
 *   • PrismaNotificationsRepository.create() — ЕДИНСТВЕННАЯ точка, через
 *     которую проходят ВСЕ in-app уведомления (CQRS-обработчик доменных
 *     событий, очередь BullMQ, генерация отчётов) — после успешной
 *     вставки строки вызывает hub.emit(row);
 *   • хаб веерной рассылки не делает: событие уходит только открытым
 *     потокам этого пользователя. Нет открытых потоков — emit стоит
 *     дешёвых O(set.size === 0) и ничего не создаёт (пersistence в БД уже
 *     состоялась — пользователь увидит запись при следующем заходе).
 *
 * Горизонтальное масштабирование: хаб живёт в памяти ОДНОГО процесса. При
 * запуске нескольких инстансов бэкенда за балансировщиком событие увидят
 * только клиенты, подключённые к «своему» инстансу. Профессиональное
 * развитие (см. README-уведомления в корне задачи): публикация в Redis
 * pub/sub (канал notifications:{userId}) в emit() и подписка каждого
 * инстанса на все каналы — BullMQ/Redis в проекте уже заведён (I-002),
 * адаптер — примерно 30 строк. Для ВКР с одним инстансом это избыточно,
 * поэтому сознательно отложено.
 */
@Injectable()
export class NotificationsStreamHub {
  private readonly logger = new Logger(NotificationsStreamHub.name);

  /** userId → набор колбэков открытых SSE-соединений этого пользователя. */
  private readonly subscribers = new Map<
    string,
    Set<(row: NotificationRow) => void>
  >();

  /**
   * Подписать поток пользователя. Возвращает функцию отписки —
   * SSE-обзервбл вызывает её в teardown (клиент закрыл вкладку,
   * оборвалось соединение).
   */
  subscribe(
    userId: string,
    onRow: (row: NotificationRow) => void,
  ): () => void {
    let set = this.subscribers.get(userId);
    if (!set) {
      set = new Set();
      this.subscribers.set(userId, set);
    }
    set.add(onRow);
    this.logger.debug(
      `SSE subscribe ${userId}: открытых потоков — ${set.size}`,
    );
    return () => {
      const current = this.subscribers.get(userId);
      if (!current) return;
      current.delete(onRow);
      if (current.size === 0) this.subscribers.delete(userId);
      this.logger.debug(`SSE unsubscribe ${userId}`);
    };
  }

  /** Пуш новой строки всем открытым потокам пользователя. */
  emit(row: NotificationRow): void {
    const set = this.subscribers.get(row.userId);
    if (!set || set.size === 0) return;
    for (const onRow of set) {
      try {
        onRow(row);
      } catch (err) {
        // Один умерший поток не должен ронять рассылку остальным;
        // мёртвый поток уберётся своим teardown-ом.
        this.logger.warn(
          `SSE push пользователю ${row.userId} не удался: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
  }

  /** Открыт ли хоть один поток (диагностика/метрика). */
  hasSubscribers(userId: string): boolean {
    const set = this.subscribers.get(userId);
    return Boolean(set && set.size > 0);
  }
}
