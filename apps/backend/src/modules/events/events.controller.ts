import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  UseGuards,
  NotFoundException,
  Post,
  Delete,
  Body,
} from "@nestjs/common";
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
} from "@nestjs/swagger";
import { EventsQueryService } from "./events-query.service";
import { UseInterceptors } from "@nestjs/common";
import {
  HttpCacheInterceptor,
  HttpCacheTTL,
} from "../../infrastructure/cache/http-cache.interceptor";
import { EventResponseDto } from "./dto/event-response.dto";
import { RegisterEventDto } from "./dto/register-event.dto";
import { UnregisterEventDto } from "./dto/unregister-event.dto";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { OptionalJwtAuthGuard } from "../../common/guards/optional-jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import type { AuthUser } from "../../common/interfaces/auth-user.interface";
import { RegisterForEventUseCase } from "../../application/use-cases/events/register-for-event.use-case";
import { UnregisterFromEventUseCase } from "../../application/use-cases/events/unregister-from-event.use-case";

/**
 * EventsController — HTTP-слой мероприятий (B-027: тонкий контроллер).
 *
 * Read-эндпоинты → EventsQueryService (query).
 * Write-эндпоинты → use cases (command): регистрация (B-013/B-015),
 * отмена (B-014 — за 2 часа).
 *
 * ПОРЯДОК РОУТОВ: @Get('my') ДО @Get(':id').
 */
@ApiTags("events")
@Controller("events")
export class EventsController {
  constructor(
    private readonly eventsQueryService: EventsQueryService,
    private readonly registerForEvent: RegisterForEventUseCase,
    private readonly unregisterFromEvent: UnregisterFromEventUseCase,
  ) {}

  @Get()
  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @UseInterceptors(HttpCacheInterceptor)
  @HttpCacheTTL(60)
  @ApiOperation({
    summary: "Все мероприятия (кеш анонимных ответов 60с, I-001)",
  })
  @ApiResponse({
    status: 200,
    description: "Список мероприятий",
    type: [EventResponseDto],
  })
  async getAllEvents(
    @CurrentUser() user?: AuthUser,
  ): Promise<EventResponseDto[]> {
    return this.eventsQueryService.getAllEvents(user?.id ?? null);
  }

  @Get("my")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Мои мероприятия" })
  async getMyEvents(
    @CurrentUser() user: AuthUser,
  ): Promise<EventResponseDto[]> {
    return this.eventsQueryService.getMyEvents(user.id);
  }

  @Get(":id")
  @Public()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: "Одно мероприятие по id" })
  async getEventById(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user?: AuthUser,
  ): Promise<EventResponseDto> {
    const event = await this.eventsQueryService.getEventById(
      id,
      user?.id ?? null,
    );
    if (!event) {
      throw new NotFoundException(`Мероприятие #${id} не найдено`);
    }
    return event;
  }

  /**
   * B-013 + B-015: регистрация. Лимит участников и уникальность капитана
   * проверяет EventAggregate (домен); use case оркестрирует.
   */
  @Post(":id/register")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Зарегистрироваться на мероприятие" })
  async register(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: RegisterEventDto,
    @CurrentUser() user: AuthUser,
  ) {
    const result = await this.registerForEvent.execute(
      user.id,
      id,
      dto.registrationType,
      dto.isCaptain ?? false,
    );
    return {
      success: true,
      message: dto.isCaptain
        ? "Вы записаны капитаном на мероприятие"
        : "Регистрация прошла успешно",
      ...result,
    };
  }

  /**
   * B-014: отмена записи — не позднее 2 часов до начала (ТЗ V.01.01).
   * Г-3: необязательное тело { cancelReason } — быстрая причина отписки
   * (≤ 200 символов) сохраняется в строке-истории и возвращается
   * в /events/my → userRegistration.cancelReason.
   */
  @Delete(":id/unregister")
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: "Отписаться от мероприятия (за 2 часа до начала)" })
  async unregister(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UnregisterEventDto,
    @CurrentUser() user: AuthUser,
  ) {
    await this.unregisterFromEvent.execute(user.id, id, dto?.cancelReason);
    return { success: true, message: "Отписка выполнена" };
  }
}
