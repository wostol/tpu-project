import { Inject, Injectable } from "@nestjs/common";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import type {
  PointsHistoryRepositoryPort,
  PointsHistoryEntry,
  PointsHistoryRow,
} from "../../../../application/ports/repositories/points-history.repository.port";
import type { PointsHistory as PointsHistoryModel } from "@prisma/client";

/**
 * PrismaPointsHistoryRepository — реализация PointsHistoryRepositoryPort
 * (B-025). B-022: агрегация бонусов физ-ры по периодам для экспорта.
 */
@Injectable()
export class PrismaPointsHistoryRepository implements PointsHistoryRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  async create(entry: PointsHistoryEntry): Promise<PointsHistoryRow> {
    const row = await this.db.pointsHistory.create({ data: entry });
    return this.toRow(row);
  }

  async findByUserPaged(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{ items: PointsHistoryRow[]; total: number }> {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.db.pointsHistory.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        // Аудит вкладки «Баллы»: отдаём связи операции-источника —
        // заказ и событие связанной регистрации (для ссылок «Открыть
        // заказ» / «Открыть событие» в раскрытии строки ленджера).
        include: {
          relatedRegistration: { select: { eventId: true } },
        },
      }),
      this.db.pointsHistory.count({ where: { userId } }),
    ]);
    return { items: items.map(this.toRow), total };
  }

  async sumPhysEdBonusByUser(
    from: Date,
    to: Date,
  ): Promise<Map<string, number>> {
    const rows = await this.db.pointsHistory.findMany({
      where: {
        entryType: "phys_ed_bonus",
        createdAt: { gte: from, lt: to },
      },
      select: { userId: true, points: true },
    });
    const map = new Map<string, number>();
    for (const row of rows) {
      map.set(row.userId, (map.get(row.userId) ?? 0) + row.points);
    }
    return map;
  }

  /** LR7 I.06.01: сумма бонусов физ-ры одного пользователя за период. */
  async sumUserPhysEdBonus(
    userId: string,
    from: Date,
    to: Date,
  ): Promise<number> {
    const agg = await this.db.pointsHistory.aggregate({
      where: {
        userId,
        entryType: "phys_ed_bonus",
        createdAt: { gte: from, lt: to },
      },
      _sum: { points: true },
    });
    return agg._sum.points ?? 0;
  }

  /** relatedRegistration приходит только из include (findByUserPaged);
   *  create() отдаёт row без include — поля связей будут null. */
  private toRow(
    row: PointsHistoryModel & {
      relatedRegistration?: { eventId: number } | null;
    },
  ): PointsHistoryRow {
    return {
      id: row.id,
      userId: row.userId,
      points: row.points,
      reason: row.reason,
      entryType: row.entryType as PointsHistoryRow["entryType"],
      relatedOrderId: row.relatedOrderId ?? null,
      relatedRegistrationId: row.relatedRegistrationId ?? null,
      relatedEventId: row.relatedRegistration?.eventId ?? null,
      createdAt: row.createdAt,
    };
  }
}
