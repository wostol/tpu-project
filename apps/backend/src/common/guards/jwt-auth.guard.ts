import {
  Injectable,
  ExecutionContext,
  UnauthorizedException,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuthGuard } from "@nestjs/passport";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator";
import { LastActivityService } from "../../infrastructure/security/last-activity.service";

/**
 * JwtAuthGuard — проверяет JWT в cookie или Authorization header.
 *
 * Если эндпоинт помечен @Public() — пропускает без проверки.
 * Иначе требует валидный access_token и кладёт пользователя в request.user.
 *
 * B-030 (ТЗ IS.01.03): idle timeout 15 минут — после успешной JWT-проверки
 * сверяется lastActivity пользователя (LastActivityService).
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {
  constructor(
    private reflector: Reflector,
    private readonly lastActivity: LastActivityService,
  ) {
    super();
  }

  canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) {
      return true;
    }

    return super.canActivate(context);
  }

  handleRequest<TUser = any>(
    err: unknown,
    user: TUser,
    _info?: unknown,
    _context?: ExecutionContext,
    _status?: unknown,
  ): TUser {
    if (err || !user) {
      throw err || new UnauthorizedException("Не авторизован");
    }

    // B-030: idle timeout — неактивен 15 минут → 401.
    const userId = (user as { id?: string }).id;
    if (userId && !this.lastActivity.touchAndCheck(userId)) {
      this.lastActivity.reset(userId);
      throw new UnauthorizedException("Сессия завершена: 15 минут бездействия");
    }

    return user;
  }
}
