import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  Logger,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Inject } from "@nestjs/common";
import { Observable, tap } from "rxjs";
import { AUDIT_KEY, type AuditMetadata } from "../decorators/audit.decorator";
import {
  AUDIT_LOG_REPOSITORY,
  type AuditLogRepositoryPort,
} from "../../application/ports/repository-tokens";
/**
 * AuditInterceptor — журнал аудита действий админа (B-030, ТЗ A.02.01).
 *
 * После УСПЕШНОГО выполнения эндпоинта с @Audit(action, entity) пишет
 * запись: userId, action, entity, entityId (из ответа, если есть),
 * payload (входные данные без секретов). Ошибка записи не ломает запрос.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    @Inject(AUDIT_LOG_REPOSITORY)
    private readonly auditLog: AuditLogRepositoryPort,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const metadata = this.reflector.getAllAndOverride<
      AuditMetadata | undefined
    >(AUDIT_KEY, [context.getHandler(), context.getClass()]);
    if (!metadata) {
      return next.handle();
    }

    const request = context.switchToHttp().getRequest();
    const user = request.user as { id?: string } | undefined;
    const method = String(request.method ?? "");
    const body = method === "GET" ? undefined : request.body;

    return next.handle().pipe(
      tap((response) => {
        this.writeAudit(
          user?.id ?? null,
          metadata,
          request.params,
          body,
          response,
        ).catch((err) => {
          this.logger.error(
            `Audit write failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
      }),
    );
  }

  private async writeAudit(
    userId: string | null,
    metadata: AuditMetadata,
    params: Record<string, string>,
    body: unknown,
    response: unknown,
  ): Promise<void> {
    const entityId =
      (response as { id?: string | number })?.id != null
        ? String((response as { id: string | number }).id)
        : params?.id != null
          ? String(params.id)
          : null;

    await this.auditLog.create({
      userId,
      action: metadata.action,
      entity: metadata.entity,
      entityId,
      payload: {
        params,
        body: this.redact(body),
        result: this.redact(response),
      },
    });
  }

  /** ПДн в журнал не пишем (152-ФЗ): пароли и токены вырезаем. */
  private redact(value: unknown): unknown {
    if (value == null || typeof value !== "object") return value;
    const clone: Record<string, unknown> = {
      ...(value as Record<string, unknown>),
    };
    for (const key of [
      "password",
      "token",
      "accessToken",
      "refreshToken",
      "passwordHash",
      "clientSecret",
    ]) {
      if (key in clone) clone[key] = "[REDACTED]";
    }
    return clone;
  }
}
