/**
 * AuditLogRepositoryPort — порт репозитория журнала аудита (B-030).
 */

export interface CreateAuditEntry {
  userId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  payload?: unknown;
}

export interface AuditLogRepositoryPort {
  create(entry: CreateAuditEntry): Promise<void>;
  findRecent(limit?: number): Promise<unknown[]>;
}
