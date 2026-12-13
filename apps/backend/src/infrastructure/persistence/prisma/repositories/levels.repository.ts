import { Inject, Injectable } from "@nestjs/common";
import { ConflictDomainError } from "../../../../domain/shared/domain-error";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import type {
  LevelsRepositoryPort,
  CreateLevelData,
  UpdateLevelData,
  LevelHistoryRow,
  AwardedPrizeRow,
} from "../../../../application/ports/repositories/levels.repository.port";
import { Level } from "../../../../domain/level/level.entity";
import type {
  Level as LevelModel,
  LevelHistory,
  AwardedPrize,
} from "@prisma/client";

/**
 * PrismaLevelsRepository — реализация LevelsRepositoryPort (B-025).
 * Возвращает доменную сущность Level (не Prisma-модель).
 * Включает B-019: история переходов и призы.
 */
@Injectable()
export class PrismaLevelsRepository implements LevelsRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  async findAll(): Promise<Level[]> {
    const levels = await this.db.level.findMany({
      orderBy: { minPoints: "asc" },
    });
    return levels.map((l) => new Level(this.toState(l)));
  }

  async findById(id: number): Promise<Level | null> {
    const level = await this.db.level.findUnique({ where: { id } });
    return level ? new Level(this.toState(level)) : null;
  }

  async create(data: CreateLevelData): Promise<Level> {
    // Э1 (К7): код обязателен в БД; домен-контракт требует его явно.
    if (!data.code?.trim()) {
      throw new ConflictDomainError(
        "Машинный код уровня обязателен (registration/bronze/silver/gold/platinum/siberian)",
      );
    }
    const level = await this.db.level.create({ data });
    return new Level(this.toState(level));
  }

  async update(id: number, data: UpdateLevelData): Promise<Level | null> {
    const level = await this.db.level.update({ where: { id }, data });
    return new Level(this.toState(level));
  }

  async remove(id: number): Promise<void> {
    await this.db.level.delete({ where: { id } });
  }

  // ─── B-019 ──────────────────────────────────────────────────────────────

  async recordLevelHistory(entry: {
    userId: string;
    fromLevel: number | null;
    toLevel: number;
    points: number;
  }): Promise<void> {
    await this.db.levelHistory.create({ data: entry });
  }

  async hasPrizeBeenAwarded(userId: string, levelId: number): Promise<boolean> {
    const count = await this.db.awardedPrize.count({
      where: { userId, levelId },
    });
    return count > 0;
  }

  async awardPrize(
    userId: string,
    levelId: number,
    prize: string,
  ): Promise<void> {
    await this.db.awardedPrize.create({ data: { userId, levelId, prize } });
  }

  async findLevelHistory(userId: string): Promise<LevelHistoryRow[]> {
    const rows = await this.db.levelHistory.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => this.toHistoryRow(r));
  }

  async findAwardedPrizes(userId: string): Promise<AwardedPrizeRow[]> {
    const rows = await this.db.awardedPrize.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((r) => this.toPrizeRow(r));
  }

  private toState(level: LevelModel) {
    return {
      id: level.id,
      name: level.name,
      code: level.code,
      minPoints: level.minPoints,
      bonusPercent: level.bonusPercent,
      prize: level.prize,
      color: level.color,
      description: level.description,
    };
  }

  private toHistoryRow(r: LevelHistory): LevelHistoryRow {
    return {
      id: r.id,
      userId: r.userId,
      fromLevel: r.fromLevel,
      toLevel: r.toLevel,
      points: r.points,
      createdAt: r.createdAt,
    };
  }

  private toPrizeRow(r: AwardedPrize): AwardedPrizeRow {
    return {
      id: r.id,
      userId: r.userId,
      levelId: r.levelId,
      prize: r.prize,
      createdAt: r.createdAt,
    };
  }
}
