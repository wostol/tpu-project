import { Inject, Injectable } from "@nestjs/common";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import type {
  AuditLogRepositoryPort,
  CreateAuditEntry,
} from "../../../../application/ports/repositories/audit-log.repository.port";

/**
 * PrismaAuditLogRepository — реализация AuditLogRepositoryPort (B-030).
 */
@Injectable()
export class PrismaAuditLogRepository implements AuditLogRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  async create(entry: CreateAuditEntry): Promise<void> {
    await this.db.auditLog.create({
      data: {
        userId: entry.userId,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId ?? null,
        payload: entry.payload ? JSON.stringify(entry.payload) : null,
      },
    });
  }

  async findRecent(limit: number = 100): Promise<unknown[]> {
    return this.db.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: limit,
      include: {
        user: {
          select: { id: true, email: true, firstName: true, lastName: true },
        },
      },
    });
  }
}
