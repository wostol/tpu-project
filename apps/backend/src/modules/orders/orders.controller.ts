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
import { IsIn, IsOptional, IsString, MaxLength } from "class-validator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/decorators/audit.decorator";
import { AuditInterceptor } from "../../common/interceptors/audit.interceptor";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/interfaces/auth-user.interface";
import { TransitionOrderUseCase } from "../../application/use-cases/shop/transition-order.use-case";
import { Inject } from "@nestjs/common";
import {
  ORDERS_REPOSITORY,
  type OrdersRepositoryPort,
} from "../../application/ports/repository-tokens";
import { OrderMapper } from "../shop/order-mapper";
import { NotFoundDomainError } from "../../domain/shared/domain-error";

/** B-020: целевой статус перехода. */
export class TransitionOrderDto {
  @IsIn([
    "processing",
    "preparing",
    "ready",
    "picked_up",
    "completed",
    "cancelled",
    "refunded",
  ])
  status!: string;

  /**
   * Э5 (D8/D20): причина — ОБЯЗАТЕЛЬНА для cancelled и refunded
   * (инвариант кода; пишется в Order.cancelReason и строку таймлайна).
   */
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

/**
 * OrdersController — управление жизненным циклом заказа (B-020, ТЗ).
 *
 * State machine (Э5, решение К4 — 8 канонических кодов):
 *   pending → processing → preparing → ready → picked_up → completed
 *   pending → cancelled (отмена пользователем — возврат баллов, D8)
 *   processing/preparing/ready → refunded (админ-возврат — D20)
 *   Каждый перевод пишет строку таймлайна OrderStatusHistory (§3.6).
 *
 * Роли: переводы готовит/выдаёт/завершает — ADMIN; отменить может
 * владелец (из pending) или админ.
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
    // Э5 (D8): причина отмены обязательна (владелец тоже обязан указать).
    if (dto.status === "cancelled" && !dto.reason?.trim()) {
      throw new BadRequestException("Укажите причину отмены заказа");
    }
    return this.transitionOrder.execute(id, dto.status as any, {
      changedById: user.id,
      reason: dto.reason,
    });
  }

  // ─── Именованные эндпоинты из дорожной карты B-020 ───────────────────────
  // (тонкие обёртки над transition — удобны для админ-панели/Swagger)

  @Post(":id/confirm-payment")
  @Roles("ADMIN")
  @UseGuards(RolesGuard)
  @UseInterceptors(AuditInterceptor)
  @Audit("order-confirm-payment", "Order")
  @HttpCode(HttpStatus.OK)
  confirmPayment(@Param("id", ParseIntPipe) id: number) {
    return this.transitionOrder.execute(id, "processing");
  }

  @Post(":id/mark-ready")
  @Roles("ADMIN")
  @UseGuards(RolesGuard)
  @UseInterceptors(AuditInterceptor)
  @Audit("order-mark-ready", "Order")
  @HttpCode(HttpStatus.OK)
  markReady(@Param("id", ParseIntPipe) id: number) {
    return this.transitionOrder.execute(id, "ready");
  }

  @Post(":id/pickup")
  @Roles("ADMIN")
  @UseGuards(RolesGuard)
  @UseInterceptors(AuditInterceptor)
  @Audit("order-pickup", "Order")
  @HttpCode(HttpStatus.OK)
  pickup(@Param("id", ParseIntPipe) id: number) {
    return this.transitionOrder.execute(id, "picked_up");
  }

  @Post(":id/complete")
  @Roles("ADMIN")
  @UseGuards(RolesGuard)
  @UseInterceptors(AuditInterceptor)
  @Audit("order-complete", "Order")
  @HttpCode(HttpStatus.OK)
  complete(@Param("id", ParseIntPipe) id: number) {
    return this.transitionOrder.execute(id, "completed");
  }

  @Post(":id/refund")
  @Roles("ADMIN")
  @UseGuards(RolesGuard)
  @UseInterceptors(AuditInterceptor)
  @Audit("order-refund", "Order")
  @HttpCode(HttpStatus.OK)
  refund(@Param("id", ParseIntPipe) id: number) {
    return this.transitionOrder.execute(id, "refunded");
  }

  /** Отмена (владелец из pending, админ — тоже). Возврат баллов. */
  @Post(":id/cancel")
  @HttpCode(HttpStatus.OK)
  @Audit("order-cancel", "Order")
  @UseInterceptors(AuditInterceptor)
  async cancel(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    const order = await this.orders.findById(id);
    if (!order) throw new NotFoundDomainError(`Заказ #${id} не найден`);
    if (order.userId !== user.id && user.role !== "ADMIN") {
      throw new ForbiddenException("Отменить можно только свой заказ");
    }
    return this.transitionOrder.execute(id, "cancelled");
  }
}
