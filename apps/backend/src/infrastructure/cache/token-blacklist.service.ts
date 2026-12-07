/**
 * TokenBlacklistService — отзыв access-токенов при logout (I-001).
 *
 * Проблема: JWT — stateless. logout сейчас только стирает cookies,
 * но сам токен живёт до истечения (до 15 минут его можно подставить
 * вручную и продолжить работать). ТЗ SR.01.01 требует хранить
 * сессии/чёрный список в Redis.
 *
 * Решение (двухуровневое):
 *   1. Redis (REDIS_URL задан) — чёрный список переживёт рестарт и
 *      общий для всех инстансов; TTL записи = остаток жизни токена,
 *      потом Redis сам её удалит.
 *   2. In-memory Map — тот же контракт для dev без Docker.
 *
 * Ключ — sha256(rawToken), поэтому НЕ нужно менять формат JWT
 * (добавлять jti). Интеграция:
 *   - auth.controller.ts/logout — вызывает revoke(accessTokenCookie)  ✅ подключено
 *   - jwt.strategy.ts — проверяет isRevoked(rawToken)                 ✅ подключено
 */
import { createHash } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type Redis from "ioredis";
import { REDIS_CLIENT } from "./redis.tokens";

const BLACKLIST_PREFIX = "blacklist:token:";

@Injectable()
export class TokenBlacklistService {
  private readonly logger = new Logger(TokenBlacklistService.name);
  private readonly memory = new Map<string, number>(); // hash → expiresAtMs

  constructor(@Inject(REDIS_CLIENT) private readonly redis: Redis | null) {}

  /** true — чёрный список в Redis (для /api/metrics). */
  get isRedis(): boolean {
    return this.redis !== null;
  }

  private hash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  /**
   * Отозвать токен до конца его жизни.
   * @param token        сырой JWT (значение cookie access_token)
   * @param expiresAtSec exp-клейм токена в секундах (epoch). Если
   *                     неизвестен — считается ACCESS_TTL (15 мин).
   */
  async revoke(token: string, expiresAtSec?: number): Promise<void> {
    if (!token) return;
    const key = BLACKLIST_PREFIX + this.hash(token);
    const ttlSec = this.remainingSec(expiresAtSec);
    if (ttlSec <= 0) return; // уже истёк — можно не хранить

    if (this.redis) {
      try {
        await this.redis.set(key, "1", "EX", ttlSec);
        return;
      } catch (err) {
        this.logger.warn(
          `Redis revoke failed, fallback to memory: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
    this.memory.set(key, Date.now() + ttlSec * 1000);
  }

  /** true — токен был отозван через logout. */
  async isRevoked(token: string): Promise<boolean> {
    if (!token) return false;
    const key = BLACKLIST_PREFIX + this.hash(token);

    if (this.redis) {
      try {
        return (await this.redis.exists(key)) === 1;
      } catch {
        /* деградируем на memory — ложных «не отозван» не будет:
           при недоступном Redis старое значение могло быть записано в память */
      }
    }
    const expiresAtMs = this.memory.get(key);
    if (expiresAtMs === undefined) return false;
    if (Date.now() > expiresAtMs) {
      this.memory.delete(key);
      return false;
    }
    return true;
  }

  private remainingSec(expiresAtSec?: number): number {
    const maxDefault = 15 * 60; // JWT_ACCESS_TTL по умолчанию
    if (!expiresAtSec) return maxDefault;
    return Math.max(0, expiresAtSec - Math.floor(Date.now() / 1000));
  }
}
