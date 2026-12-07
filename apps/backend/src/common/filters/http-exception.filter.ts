import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { Request, Response } from "express";
import type { DomainError } from "../../domain/shared/domain-error";

/**
 * Глобальный exception filter — единый JSON-формат ошибок
 * { statusCode, message, error, timestamp, path }.
 *
 * B-028: ЕДИНСТВЕННОЕ место, где доменные ошибки маппятся в HTTP-коды.
 * Домен и use cases бросают DomainError (code: NOT_FOUND / CONFLICT / …),
 * не зная про HTTP. Здесь код → статус:
 *   NOT_FOUND → 404 · CONFLICT → 409 · VALIDATION → 400
 *   INVALID_TRANSITION → 409 · UNAUTHORIZED → 401
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status: number;
    let message: string | string[];
    let error: string;

    if (this.isDomainError(exception)) {
      // B-028: доменная ошибка → HTTP по коду.
      const codeMap: Record<string, [number, string]> = {
        NOT_FOUND: [HttpStatus.NOT_FOUND, "Not Found"],
        CONFLICT: [HttpStatus.CONFLICT, "Conflict"],
        VALIDATION: [HttpStatus.BAD_REQUEST, "Bad Request"],
        INVALID_TRANSITION: [HttpStatus.CONFLICT, "Invalid Transition"],
        UNAUTHORIZED: [HttpStatus.UNAUTHORIZED, "Unauthorized"],
      };
      const [code, name] = codeMap[exception.code] ?? [
        HttpStatus.INTERNAL_SERVER_ERROR,
        "Internal Server Error",
      ];
      status = code;
      message = exception.message;
      error = name;
      this.logger.warn(`DomainError [${exception.code}]: ${exception.message}`);
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();
      if (typeof res === "string") {
        message = res;
        error = exception.name;
      } else if (typeof res === "object" && res !== null) {
        const r = res as Record<string, unknown>;
        message = (r.message as string | string[]) ?? exception.message;
        error = (r.error as string) ?? exception.name;
      } else {
        message = exception.message;
        error = exception.name;
      }
    } else {
      // Не HttpException — внутренняя ошибка сервера
      status = HttpStatus.INTERNAL_SERVER_ERROR;
      message = "Внутренняя ошибка сервера";
      error = "Internal Server Error";
      this.logger.error(
        `Unhandled exception: ${exception instanceof Error ? exception.stack : exception}`,
      );
    }

    const body = {
      statusCode: status,
      message,
      error,
      timestamp: new Date().toISOString(),
      path: request.url,
    };

    response.status(status).json(body);
  }

  /** DomainError — instanceof не работает через абстрактный класс после транспиляции? Работает; но на всякий случай duck-проверка code. */
  private isDomainError(exception: unknown): exception is DomainError {
    return (
      exception instanceof Error &&
      "code" in exception &&
      typeof (exception as DomainError).code === "string"
    );
  }
}
