import { Injectable, Logger } from "@nestjs/common";

/**
 * LastActivityService — idle timeout 15 минут (B-030, ТЗ IS.01.03).
 *
 * ТЗ: сессия должна завершаться после 15 минут бездействия.
 * Дорожная карта предлагает хранить lastActivity в Redis; Redis
 * подключается в Фазе 3 (I-001), поэтому сейчас — in-memory карта
 * (локальный кеш, без дополнительного middleware). При подключении
 * Redis реализация меняется только здесь — JwtAuthGuard зависит от
 * этого сервиса, а не от хранилища.
 *
 * Ограничение in-memory: не шарится между инстансами. Для
 * микросервис-монолита на данном этапе допустимо.
 */

const IDLE_TIMEOUT_MS = 15 * 60 * 1000;

@Injectable()
export class LastActivityService {
  private readonly logger = new Logger(LastActivityService.name);
  private lastActivity = new Map<string, number>();

  /** Вызывается JwtAuthGuard'ом при каждом авторизованном запросе. */
  touch(userId: string): void {
    this.lastActivity.set(userId, Date.now());
  }

  /**
   * Проверка: не истёк ли idle timeout.
   * @returns true, если пользователь активен (или ещё не трекался —
   *          старые refresh-токены не должны отваливаться мгновенно).
   */
  isActive(userId: string): boolean {
    const last = this.lastActivity.get(userId);
    if (last == null) return true;
    return Date.now() - last < IDLE_TIMEOUT_MS;
  }

  /** Сброс при логауте. */
  reset(userId: string): void {
    this.lastActivity.delete(userId);
  }

  /** Периодическая чистка (вызывается при touch, O(1) амортизированно). */
  private cleanup(): void {
    const now = Date.now();
    for (const [userId, ts] of this.lastActivity) {
      if (now - ts > IDLE_TIMEOUT_MS) {
        this.lastActivity.delete(userId);
      }
    }
  }

  touchAndCheck(userId: string): boolean {
    if (this.lastActivity.size > 10_000) this.cleanup();
    const active = this.isActive(userId);
    if (!active) {
      this.logger.warn(`Idle timeout 15 мин для ${userId}`);
      return false;
    }
    this.touch(userId);
    return true;
  }
}
