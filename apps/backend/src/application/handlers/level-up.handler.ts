import { Inject, Injectable, Logger } from "@nestjs/common";
import { IEventHandler, EventsHandler } from "@nestjs/cqrs";
import {
  LEVELS_REPOSITORY,
  USERS_REPOSITORY,
  type LevelsRepositoryPort,
  type UsersRepositoryPort,
} from "../ports/repository-tokens";
import { UNIT_OF_WORK, type UnitOfWorkPort } from "../ports/unit-of-work.port";
import { EVENT_BUS_PORT, type IEventBusPort } from "../ports/event-bus.port";
import { PointsAwarded } from "../../domain/user/events/points-awarded.event";
import { LevelUp } from "../../domain/user/events/level-up.event";
import { Level } from "../../domain/level/level.entity";

/**
 * LevelUpHandler — автоматический переход уровней с выдачей призов
 * (B-019, ТЗ FA.04.01–04.03; B-024, диаграмма 2).
 *
 * ПОДПИСАН НА PointsAwarded на уровне DI (CqrsModule сканирует
 * @EventsHandler) — гарантия дорожной карты: «после начисления баллов
 * ВСЕГДА проверяется уровень», никто не забудет вызвать проверку.
 *
 * Алгоритм (B-019):
 *   1. Найти максимальный уровень, чей minPoints ≤ newBalance.
 *   2. Если он выше текущего — для каждого пропущенного уровня записать
 *      LevelHistory и выдать приз в AwardedPrize (если ещё не выдавался).
 *   3. Обновить User.currentLevelId + User.physEdBonusPercent (B-016:
 *      личный % дублирования баллов в физ-ру — снимок с нового уровня).
 *   4. Опубликовать LevelUp → уведомление (FA.04.03).
 */
@EventsHandler(PointsAwarded)
@Injectable()
export class LevelUpHandler implements IEventHandler<PointsAwarded> {
  private readonly logger = new Logger(LevelUpHandler.name);

  constructor(
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepositoryPort,
    @Inject(LEVELS_REPOSITORY) private readonly levels: LevelsRepositoryPort,
    @Inject(UNIT_OF_WORK) private readonly uow: UnitOfWorkPort,
    @Inject(EVENT_BUS_PORT) private readonly bus: IEventBusPort,
  ) {}

  async handle(event: PointsAwarded): Promise<void> {
    const user = await this.users.findById(event.userId);
    if (!user) {
      this.logger.warn(`LevelUp: пользователь ${event.userId} не найден`);
      return;
    }

    const levels = await this.levels.findAll();
    const target = Level.highestReached(levels, event.newLifetimeBalance);
    if (!target) return;

    const currentId = user.currentLevelId;
    if (currentId != null && target.id === currentId) {
      return; // Уровень не изменился.
    }

    // Пропущенные уровни: выше текущего и достигнутые новым балансом.
    const crossed = Level.levelsAbove(levels, currentId).filter((l) =>
      l.isReached(event.newLifetimeBalance),
    );
    // Если currentId неизвестен — считаем только целевой уровень.
    const toProcess = crossed.length > 0 ? crossed : [target];

    const prizes: string[] = [];
    await this.uow.run(async (repos) => {
      for (const level of toProcess) {
        await repos.levels.recordLevelHistory({
          userId: event.userId,
          fromLevel: currentId,
          toLevel: level.id,
          points: event.newLifetimeBalance,
        });
        // Однократность приза: @@unique([userId, levelId]) + явная проверка.
        if (
          level.prize &&
          !(await repos.levels.hasPrizeBeenAwarded(event.userId, level.id))
        ) {
          await repos.levels.awardPrize(event.userId, level.id, level.prize);
          prizes.push(level.prize);
        }
      }
      // Шаг 3: фиксируем текущий уровень + снимок % бонуса физ-ры (B-016).
      await repos.users.changeLevel(
        event.userId,
        target.id,
        target.bonusPercent,
      );
    });

    this.logger.log(
      `LevelUp: ${event.userId} → «${target.name}» (баланс ${event.newLifetimeBalance}), призов: ${prizes.length}`,
    );

    // Шаг 4: событие → уведомление пользователю.
    await this.bus.publish(
      new LevelUp(
        event.userId,
        currentId,
        target.id,
        target.name,
        prizes,
        event.newLifetimeBalance,
      ),
    );
  }
}
