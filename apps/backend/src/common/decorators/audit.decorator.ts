import { SetMetadata } from "@nestjs/common";

export const AUDIT_KEY = "audit";

/**
 * @Audit() — помечает admin-эндпоинт для записи в журнал аудита (B-030).
 *
 * AuditInterceptor после УСПЕШНОГО выполнения пишет в AuditLog:
 * кто (request.user.id), что (action), над чем (entity), с какими данными.
 *
 * @example
 *   @Post('attendance')
 *   @Roles('ADMIN')
 *   @Audit('mark-attendance', 'EventRegistration')
 *   markAttendance(...) {}
 */
export const Audit = (action: string, entity: string) =>
  SetMetadata(AUDIT_KEY, { action, entity });

export interface AuditMetadata {
  action: string;
  entity: string;
}
