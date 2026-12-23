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
        // заказ» / «Открыть событие» в модалке «Детали операции»).
        // Модалка (аудит профиля): контекст участия — результат,
        // капитанство, сборная и тип записи из регистрации.
        include: {
          relatedRegistration: {
            select: {
              eventId: true,
              result: true,
              isCaptain: true,
              isInUniversityTeam: true,
              registrationType: true,
            },
          },
        },
      }),
      this.db.pointsHistory.count({ where: { userId } }),
    ]);

    // Название команды, в которой пользователь играл на событии
    // (TeamMember approved; «один пользователь — одна команда на
    // событие», D5) — для строки «Команда «…»» в модалке. Один
    // доп. запрос на страницу вместо N+1 по строкам.
    const rows = items as Array<
      PointsHistoryModel & {
        relatedRegistration?: {
          eventId: number;
          result: string | null;
          isCaptain: boolean;
          isInUniversityTeam: boolean;
          registrationType: string;
        } | null;
      }
    >;
    const eventIds = [
      ...new Set(
        rows
          .map((r) => r.relatedRegistration?.eventId)
          .filter((id): id is number => id != null),
      ),
    ];
    const teamByEvent = new Map<number, string>();
    if (eventIds.length > 0) {
      const memberships = await this.db.teamMember.findMany({
        where: {
          userId,
          eventId: { in: eventIds },
          status: "approved",
        },
        select: { eventId: true, team: { select: { name: true } } },
      });
      for (const m of memberships) {
        teamByEvent.set(m.eventId, m.team.name);
      }
    }

    return {
      items: rows.map((row) => this.toRow(row, teamByEvent)),
      total,
    };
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
      relatedRegistration?: {
        eventId: number;
        result: string | null;
        isCaptain: boolean;
        isInUniversityTeam: boolean;
        registrationType: string;
      } | null;
    },
    teamByEvent?: Map<number, string>,
  ): PointsHistoryRow {
    const reg = row.relatedRegistration ?? null;
    return {
      id: row.id,
      userId: row.userId,
      points: row.points,
      reason: row.reason,
      entryType: row.entryType as PointsHistoryRow["entryType"],
      relatedOrderId: row.relatedOrderId ?? null,
      relatedRegistrationId: row.relatedRegistrationId ?? null,
      relatedEventId: reg?.eventId ?? null,
      relatedResult: reg?.result ?? null,
      relatedIsCaptain: reg?.isCaptain ?? false,
      relatedIsUniversityTeam: reg?.isInUniversityTeam ?? false,
      relatedRegistrationType: reg?.registrationType ?? null,
      relatedTeamName:
        reg?.eventId != null && teamByEvent
          ? (teamByEvent.get(reg.eventId) ?? null)
          : null,
      createdAt: row.createdAt,
    };
  }
}
