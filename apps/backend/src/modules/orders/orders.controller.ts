import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  UseGuards,
  UseInterceptors,
  HttpCode,
  HttpStatus,
  ForbiddenException,
  BadRequestException,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/decorators/audit.decorator";
import { AuditInterceptor } from "../../common/interceptors/audit.interceptor";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/interfaces/auth-user.interface";
import { TransitionOrderUseCase } from "../../application/use-cases/shop/transition-order.use-case";
import { SendPickupReminderUseCase } from "../../application/use-cases/shop/send-pickup-reminder.use-case";
import { Inject } from "@nestjs/common";
import {
  ORDERS_REPOSITORY,
  type OrdersRepositoryPort,
} from "../../application/ports/repository-tokens";
import { OrderMapper } from "../shop/order-mapper";
import {
  NotFoundDomainError,
  ConflictDomainError,
} from "../../domain/shared/domain-error";

/** B-020: целевой статус перехода (5 статусов, вопрос 5 аудита). */
export class TransitionOrderDto {
  @IsIn(["preparing", "ready", "completed", "cancelled"])
  status!: string;

  /**
   * D8: причина — ОБЯЗАТЕЛЬНА для cancelled (инвариант; пишется в
   * Order.cancelReason и строку таймлайна).
   */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  /**
   * Вопрос 2 аудита: код получения. Обязателен для completed, если у заказа
   * есть сохранённый код (у готовых к выдаче он есть всегда).
   */
  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/, { message: "Код получения — 6 цифр" })
  pickupCode?: string;
}

/** Тело «Выдан» (ready → completed): код студента из уведомления. */
export class CompleteOrderDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: "Код получения — 6 цифр" })
  pickupCode!: string;
}

/** Тело отмены: причина обязательна (D8). */
export class CancelOrderDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

/**
 * OrdersController — управление жизненным циклом заказа (B-020, ТЗ).
 *
 * State machine — 5 статусов (ответ владельца на вопрос 5 аудита,
 * выдача «из рук в руки»):
 *   pending → preparing → ready → completed
 *   pending | preparing | ready → cancelled (возврат баллов, причина обязательна)
 *   completed / cancelled — терминальные.
 *
 * Роли: переводы готовит/выдаёт/завершает — ADMIN; отменить может
 * владелец (только из pending, ответ на вопрос 3) или админ (из любого
 * нетерминального). Студент в обоих случаях видит просто «Отменён»;
 * кто отменил и почему — в истории изменений заказа.
 *
 * GET /api/orders — мои заказы (совместимость: профиль берёт отсюда).
 */
@ApiTags("orders")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("orders")
export class OrdersController {
  constructor(
    private readonly transitionOrder: TransitionOrderUseCase,
    private readonly sendPickupReminder: SendPickupReminderUseCase,
    @Inject(ORDERS_REPOSITORY) private readonly orders: OrdersRepositoryPort,
    private readonly orderMapper: OrderMapper,
  ) {}

  @Get()
  @ApiOperation({ summary: "Мои заказы" })
  async getMyOrders(@CurrentUser() user: AuthUser) {
    const orders = await this.orders.findByUserId(user.id);
    return orders.map((o) => this.orderMapper.toSummary(o));
  }

  @Get(":id")
  @ApiOperation({ summary: "Детали моего заказа" })
  async getOrder(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    const order = await this.orders.findById(id);
    if (!order || order.userId !== user.id) {
      throw new NotFoundDomainError("Заказ не найден");
    }
    return this.orderMapper.toDetail(order);
  }

  /**
   * Э5 (§3.6): таймлайн заказа — строки OrderStatusHistory (from/to/кем/
   * когда/причина). Единственный источник дат фактов для карточки в ЛК.
   */
  @Get(":id/timeline")
  @ApiOperation({ summary: "Таймлайн статусов заказа (Э5)" })
  async getTimeline(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    const order = await this.orders.findById(id);
    if (!order || order.userId !== user.id) {
      throw new NotFoundDomainError("Заказ не найден");
    }
    return this.orders.findTimeline(id);
  }

  /**
   * Универсальный переход статуса. Валидацию выполняет
   * OrderAggregate.transitionTo — запрещённый переход → 409.
   */
  @Post(":id/transition")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: "Перевод заказа по state machine (B-020)" })
  async transition(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: TransitionOrderDto,
    @CurrentUser() user: AuthUser,
  ) {
    // Отменить из pending может владелец; остальные переходы — админ.
    const isAdmin = user.role === "ADMIN";
    const order = await this.orders.findById(id);
    if (!order) throw new NotFoundDomainError(`Заказ #${id} не найден`);
    const isOwner = order.userId === user.id;
    if (!isAdmin && !(isOwner && dto.status === "cancelled")) {
      throw new ForbiddenException(
        "Управление статусом заказа доступно администратору",
      );
    }
    // D8: причина отмены обязательна (владелец тоже обязан указать).
    if (dto.status === "cancelled" && !dto.reason?.trim()) {
      throw new BadRequestException("Укажите причину отмены заказа");
    }
    // Вопрос 3 аудита («оставляем так»): студент отменяет ТОЛЬКО из pending.
    // После подтверждения отмена — привилегия админа (как в /cancel).
    if (!isAdmin && dto.status === "cancelled" && order.status !== "pending") {
      throw new ConflictDomainError(
        "После подтверждения заказ отменяет администратор",
      );
    }
    return this.transitionOrder.execute(id, dto.status as any, {
      changedById: user.id,
      reason: dto.reason,
      pickupCode: dto.pickupCode,
    });
  }

  /**
   * D19 (B-203): напоминание о выдаче — админ жмёт кнопку → письмо по
   * шаблону «напоминание о выдаче» (SMTP ТПУ, D22) + фиксация факта
   * (pickupReminderCount/SentAt) + аудит. Никаких cron-автоотмен.
   */
  @Post(":id/remind")
  @Roles("ADMIN")
  @UseGuards(RolesGuard)
  @UseInterceptors(AuditInterceptor)
  @Audit("order-pickup-reminder", "Order")
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: "Напомнить о выдаче (D19): письмо + счётчик (B-203)",
  })
  remind(@Param("id", ParseIntPipe) id: number, @CurrentUser() user: AuthUser) {
    return this.sendPickupReminder.execute(id, user.id);
  }

  // ─── Именованные эндпоинты оператора точки выдачи (вопросы 2/5) ────────
  // Три физических действия + отмена; все передают changedById (К3) и
  // reason (К2) — таймлайн всегда знает актёра и причину.

  /** «Подтвердить заказ»: pending → preparing. */
  @Post(":id/mark-preparing")
  @ApiOperation({ summary: "Подтвердить заказ: pending → preparing" })
  @Roles("ADMIN")
  @UseGuards(RolesGuard)
  @UseInterceptors(AuditInterceptor)
  @Audit("order-mark-preparing", "Order")
  @HttpCode(HttpStatus.OK)
  markPreparing(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.transitionOrder.execute(id, "preparing", {
      changedById: user.id,
    });
  }

  /**
   * «Готов к выдаче»: preparing → ready. Генерирует код получения
   * (вопрос 2 аудита): он приходит студенту с уведомлением и письмом,
   * а при выдаче админ сверяет его (эндпоинт complete).
   */
  @Post(":id/mark-ready")
  @ApiOperation({
    summary: "Готов к выдаче: preparing → ready (+код получения студенту)",
  })
  @Roles("ADMIN")
  @UseGuards(RolesGuard)
  @UseInterceptors(AuditInterceptor)
  @Audit("order-mark-ready", "Order")
  @HttpCode(HttpStatus.OK)
  markReady(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.transitionOrder.execute(id, "ready", {
      changedById: user.id,
    });
  }

  /**
   * «Выдан» (ready → completed): админ вводит код студента в момент
   * передачи из рук в руки. Неверный код → 400, заказ остаётся в ready.
   * Легаси-заказы без кода завершаются без сверки (см. use case).
   */
  @Post(":id/complete")
  @ApiOperation({
    summary: "Выдан: ready → completed (по коду получения студента)",
  })
  @Roles("ADMIN")
  @UseGuards(RolesGuard)
  @UseInterceptors(AuditInterceptor)
  @Audit("order-complete", "Order")
  @HttpCode(HttpStatus.OK)
  complete(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: CompleteOrderDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.transitionOrder.execute(id, "completed", {
      changedById: user.id,
      pickupCode: dto.pickupCode,
    });
  }

  /**
   * «Отменить»: причина обязательна (D8). Владелец — только из pending
   * (ответ на вопрос 3 аудита: «оставляем так»); админ — из любого
   * нетерминального. Баллы возвращаются, остатки восстанавливаются.
   * Студент видит просто «Отменён»; актёр и причина — в таймлайне.
   */
  @Post(":id/cancel")
  @ApiOperation({ summary: "Отмена заказа с причиной (D8, возврат баллов)" })
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(AuditInterceptor)
  @Audit("order-cancel", "Order")
  async cancel(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: CancelOrderDto,
    @CurrentUser() user: AuthUser,
  ) {
    const order = await this.orders.findById(id);
    if (!order) throw new NotFoundDomainError(`Заказ #${id} не найден`);
    const isOwner = order.userId === user.id;
    const isAdmin = user.role === "ADMIN";
    if (!isOwner && !isAdmin) {
      throw new ForbiddenException("Отменить можно только свой заказ");
    }
    if (!isAdmin && order.status !== "pending") {
      throw new ConflictDomainError(
        "После подтверждения заказ отменяет администратор",
      );
    }
    if (!dto.reason?.trim()) {
      throw new BadRequestException("Укажите причину отмены заказа");
    }
    return this.transitionOrder.execute(id, "cancelled", {
      changedById: user.id,
      reason: dto.reason,
    });
  }
}
