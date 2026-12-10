/**
 * PointsHistoryRepositoryPort — порт репозитория истории баллов (B-025).
 */

export interface PointsHistoryEntry {
  userId: string;
  points: number;
  reason: string;
  entryType: "points" | "purchase" | "phys_ed_bonus";
}

export interface PointsHistoryRow extends PointsHistoryEntry {
  id: number;
  createdAt: Date;
}

export interface PointsHistoryRepositoryPort {
  create(entry: PointsHistoryEntry): Promise<PointsHistoryRow>;
  findByUserPaged(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{ items: PointsHistoryRow[]; total: number }>;
  /**
   * B-022: сумма бонусов физ-ры по пользователям за период
   * (для экспорта кафедре ФФК).
   */
  sumPhysEdBonusByUser(from: Date, to: Date): Promise<Map<string, number>>;
  /**
   * LR7 I.06.01 («бонус по физкультуре, накоплено за семестр»): сумма
   * бонусов физ-ры ОДНОГО пользователя за период.
   */
  sumUserPhysEdBonus(userId: string, from: Date, to: Date): Promise<number>;
}
