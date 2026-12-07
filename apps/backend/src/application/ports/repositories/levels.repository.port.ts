import type { Level } from "../../../domain/level/level.entity";

/**
 * LevelsRepositoryPort — порт репозитория уровней (B-025).
 * Включает историю переходов и выданные призы (B-019) — данные одного
 * агрегата «уровень».
 */

export interface CreateLevelData {
  name: string;
  minPoints: number;
  description?: string | null;
  bonusPercent?: number;
  prize?: string | null;
  color?: string;
  code?: string | null;
}

export interface UpdateLevelData {
  name?: string;
  minPoints?: number;
  description?: string | null;
  bonusPercent?: number;
  prize?: string | null;
  color?: string;
  code?: string | null;
}

export interface LevelHistoryRow {
  id: number;
  userId: string;
  fromLevel: number | null;
  toLevel: number;
  points: number;
  createdAt: Date;
}

export interface AwardedPrizeRow {
  id: number;
  userId: string;
  levelId: number;
  prize: string;
  createdAt: Date;
}

export interface LevelsRepositoryPort {
  findAll(): Promise<Level[]>;
  findById(id: number): Promise<Level | null>;
  create(data: CreateLevelData): Promise<Level>;
  update(id: number, data: UpdateLevelData): Promise<Level | null>;
  remove(id: number): Promise<void>;

  // ─── B-019: история уровней и призы ────────────────────────────────────
  recordLevelHistory(entry: {
    userId: string;
    fromLevel: number | null;
    toLevel: number;
    points: number;
  }): Promise<void>;
  /** Приз уже выдавался за этот уровень? (@@unique(userId, levelId)). */
  hasPrizeBeenAwarded(userId: string, levelId: number): Promise<boolean>;
  awardPrize(userId: string, levelId: number, prize: string): Promise<void>;
  findLevelHistory(userId: string): Promise<LevelHistoryRow[]>;
  findAwardedPrizes(userId: string): Promise<AwardedPrizeRow[]>;
}
