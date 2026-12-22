import { Inject, Injectable, Logger } from "@nestjs/common";
import { IEventHandler, EventsHandler } from "@nestjs/cqrs";
import { SyncAchievementsUseCase } from "../use-cases/achievements/sync-achievements.use-case";
import { PointsAwarded } from "../../domain/user/events/points-awarded.event";
import { AttendanceMarked } from "../../domain/event/events/attendance-marked.event";

/**
 * AchievementsHandler — авто-выдача достижений (B-031, диаграмма 2).
 *
 * ПОДПИСАН на PointsAwarded и AttendanceMarked на уровне DI (CqrsModule
 * сканирует @EventsHandler) — гарантия: после любой активности, влияющей
 * на ачивки (баллы → уровень, отметка присутствия → счётчики посещений),
 * витрина пересчитывается, никто не забывает вызвать синхронизацию.
 *
 * AttendanceMarked нужен ОТДЕЛЬНО от PointsAwarded: отметка присутствия
 * засчитывается в ачивки-счётчики (посетил N мероприятий) даже если
 * баллы за неё не начислялись.
 *
 * Изолирован (как NotificationHandler): ошибка синхронизации логируется
 * и НЕ ломает основной флоу (начисление/отметку).
 */
@EventsHandler(PointsAwarded, AttendanceMarked)
@Injectable()
export class AchievementsHandler
  implements IEventHandler<PointsAwarded | AttendanceMarked>
{
  private readonly logger = new Logger(AchievementsHandler.name);

  constructor(
    @Inject(SyncAchievementsUseCase)
    private readonly sync: SyncAchievementsUseCase,
  ) {}

  async handle(event: PointsAwarded | AttendanceMarked): Promise<void> {
    const userIds =
      event instanceof PointsAwarded
        ? [event.userId]
        : event.entries.filter((e) => e.isPresent).map((e) => e.userId);

    for (const userId of new Set(userIds)) {
      try {
        await this.sync.execute(userId);
      } catch (err) {
        this.logger.error(
          `Achievements: синхронизация для ${userId} не удалась: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }
}
