/**
 * PointsHistoryRepositoryPort — порт репозитория истории баллов (B-025).
 */

export interface PointsHistoryEntry {
  userId: string;
  points: number;
  reason: string;
  /**
   * B-022 + Э1: тип записи — points | purchase | phys_ed_bonus | refund.
   * refund — возврат баллов при отмене/возврате заказа (D20).
   */
  entryType: "points" | "purchase" | "phys_ed_bonus" | "refund";
  /** Э1 (§3.8): связь с операцией-источником (refund при отмене заказа). */
  relatedOrderId?: number | null;
  /** Э1 (§3.8): связь с регистрацией (корректировка отметки). */
  relatedRegistrationId?: number | null;
}

export interface PointsHistoryRow extends PointsHistoryEntry {
  id: number;
  createdAt: Date;
  /**
   * Аудит вкладки «Баллы» (фронт, декабрь 2026): связи операции-источника
   * для раскрытия строк ленджера. relatedEventId — событие связанной
   * регистрации (registration.eventId); null, если связи нет. Поля уже
   * есть в модели (Э1 §3.8) — раньше просто не возвращались клиенту.
   */
  relatedOrderId?: number | null;
  relatedRegistrationId?: number | null;
  relatedEventId?: number | null;
  /**
   * Модалка «Детали операции» (аудит профиля, пожелание владельца):
   * контекст участия из связанной регистрации — результат, капитанство,
   * сборная, тип записи (участник/болельщик) и название команды, в
   * которой пользователь играл на событии (TeamMember approved).
   * null/undefined — контекст неизвестен (легаси-записи без связи).
   */
  relatedResult?: string | null;
  relatedIsCaptain?: boolean;
  relatedIsUniversityTeam?: boolean;
  relatedRegistrationType?: string | null;
  relatedTeamName?: string | null;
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
