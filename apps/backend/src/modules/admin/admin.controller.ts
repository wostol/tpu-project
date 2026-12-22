import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
  UseInterceptors,
  HttpCode,
  HttpStatus,
  BadRequestException,
  ConflictException,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  Validate,
} from "class-validator";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/decorators/audit.decorator";
import { AuditInterceptor } from "../../common/interceptors/audit.interceptor";
import { StrongPasswordConstraint } from "../../shared/validators/strong-password.validator";
import { PrismaService } from "../../infrastructure/persistence/prisma/prisma.service";
import * as bcrypt from "bcrypt";
import { Inject } from "@nestjs/common";
import {
  AUDIT_LOG_REPOSITORY,
  type AuditLogRepositoryPort,
} from "../../application/ports/repository-tokens";

/** B-023: DTO справочника (код + название). */
export class UpsertDictionaryDto {
  @IsString()
  @MaxLength(50)
  code!: string;

  @IsString()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  description?: string;
}

/** B-030: DTO создания админа/PF с парольной политикой. */
export class CreateAdminUserDto {
  @IsEmail({}, { message: "Некорректный email" })
  email!: string;

  /** IS.01.03: 8+ символов, mixed case, цифры. */
  @Validate(StrongPasswordConstraint, {
    message: "Пароль: минимум 8 символов, заглавные/строчные буквы и цифры",
  })
  password!: string;

  @IsString()
  @MinLength(2)
  firstName!: string;

  @IsString()
  @MinLength(2)
  lastName!: string;

  @IsIn(["ADMIN", "PF"])
  role!: "ADMIN" | "PF";

  @IsOptional()
  @IsString()
  username?: string;
}

/**
 * AdminController — админ-справочники и журнал (B-023, B-030).
 *
 * Справочники (ТЗ C.02.01–02.05): «Типы мероприятий», «Роли».
 * Простой CRUD без бизнес-инвариантов — тонкие контроллеры поверх
 * словарных таблиц (как разрешает B-023: управлять через Swagger/curl).
 *
 * B-030: создание админ-аккаунтов с парольной политикой IS.01.03.
 */
@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(AuditInterceptor)
@Roles("ADMIN")
@Controller("admin")
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUDIT_LOG_REPOSITORY)
    private readonly auditLog: AuditLogRepositoryPort,
  ) {}

  // ─── C.02.01: Типы мероприятий ──────────────────────────────────────────

  @Get("event-types")
  @ApiOperation({ summary: "Справочник «Типы мероприятий» (B-023)" })
  listEventTypes() {
    return this.prisma.eventType.findMany({ orderBy: { id: "asc" } });
  }

  @Post("event-types")
  @ApiOperation({ summary: "Создать тип мероприятия" })
  @Audit("create-event-type", "EventType")
  createEventType(@Body() dto: UpsertDictionaryDto) {
    return this.prisma.eventType.create({
      data: { code: dto.code, name: dto.name },
    });
  }

  @Put("event-types/:id")
  @ApiOperation({ summary: "Изменить тип мероприятия" })
  @Audit("update-event-type", "EventType")
  updateEventType(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpsertDictionaryDto,
  ) {
    return this.prisma.eventType.update({
      where: { id },
      data: { code: dto.code, name: dto.name },
    });
  }

  @Delete("event-types/:id")
  @ApiOperation({ summary: "Удалить тип мероприятия" })
  @Audit("delete-event-type", "EventType")
  async removeEventType(@Param("id", ParseIntPipe) id: number) {
    await this.prisma.eventType.delete({ where: { id } });
    return { success: true };
  }

  // ─── C.02.02: Роли ──────────────────────────────────────────────────────

  @Get("roles")
  @ApiOperation({ summary: "Справочник «Роли» (B-023)" })
  listRoles() {
    return this.prisma.role.findMany({ orderBy: { id: "asc" } });
  }

  @Post("roles")
  @ApiOperation({ summary: "Создать роль" })
  @Audit("create-role", "Role")
  createRole(@Body() dto: UpsertDictionaryDto) {
    return this.prisma.role.create({
      data: {
        code: dto.code,
        name: dto.name,
        ...(dto.description && { description: dto.description }),
      },
    });
  }

  @Put("roles/:id")
  @ApiOperation({ summary: "Изменить роль" })
  @Audit("update-role", "Role")
  updateRole(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpsertDictionaryDto,
  ) {
    return this.prisma.role.update({
      where: { id },
      data: {
        code: dto.code,
        name: dto.name,
        ...(dto.description !== undefined && { description: dto.description }),
      },
    });
  }

  @Delete("roles/:id")
  @ApiOperation({ summary: "Удалить роль" })
  @Audit("delete-role", "Role")
  async removeRole(@Param("id", ParseIntPipe) id: number) {
    await this.prisma.role.delete({ where: { id } });
    return { success: true };
  }

  // ─── B-030: управление админ/PF-аккаунтами ──────────────────────────────

  /**
   * Создание админ/PF аккаунта с парольной политикой (IS.01.03):
   * 8+ символов, mixed case, цифры. Хэш — bcrypt (10 rounds).
   * С4 (аудит): дубликат email — 409 Conflict (раньше отдавался 200
   * с success:false — клиент не видел ошибку).
   */
  @Post("users")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Создать ADMIN/PF с парольной политикой (B-030)" })
  @Audit("create-admin-user", "User")
  async createAdminUser(@Body() dto: CreateAdminUserDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    if (existing) {
      throw new ConflictException("Пользователь с таким email уже существует");
    }
    const passwordHash = await bcrypt.hash(dto.password, 10);
    // 3НФ: User.roleId — FK на справочник Role. dto.role — КОД роли
    // ("ADMIN" | "PF"), резолвим в roleId на границе persistence.
    const role = await this.prisma.role.findUnique({
      where: { code: dto.role },
    });
    if (!role) {
      throw new BadRequestException(
        `Роль «${dto.role}» отсутствует в справочнике Role`,
      );
    }
    const user = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase(),
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        username: dto.username ?? null,
        roleId: role.id,
      },
      select: {
        id: true,
        email: true,
        role: { select: { code: true } },
        firstName: true,
        lastName: true,
      },
    });
    // Контракт API не изменился: роль отдаётся кодом-строкой, как раньше.
    return { success: true, user: { ...user, role: user.role.code } };
  }

  // ─── B-030: журнал аудита ───────────────────────────────────────────────

  @Get("audit-log")
  @ApiOperation({ summary: "Журнал аудита действий (B-030, A.02.01)" })
  listAuditLog() {
    return this.auditLog.findRecent(100);
  }
}
