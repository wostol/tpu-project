import {
  Body,
  Controller,
  Get,
  Put,
  Query,
  UseGuards,
  Param,
  ParseIntPipe,
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { ProfileService } from "./profile.service";
import { NotificationSettingsService } from "./notification-settings.service";
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_CATEGORIES,
  type NotificationChannel,
  type NotificationCategory,
} from "../../application/ports/repository-tokens";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/interfaces/auth-user.interface";

/** Р3 (F-133, D10): тело PUT /profile/pd-consent. */
export class AcceptPdConsentDto {
  /** Версия принимаемого текста (пусто = актуальная на бэкенде). */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  version?: string;

  /** Источник факта: banner (плашка на входе) | sso_first_login | … */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  source?: string;
}

/**
 * Аудит apps-user-site (F4/F5): одна строка матрицы настроек уведомлений
 * (канал × категория). Значения вне справочников — 400 на валидации.
 */
export class NotificationSettingItemDto {
  /** Канал доставки: email | push (push — задел под PWA-рассылку). */
  @IsIn([...NOTIFICATION_CHANNELS])
  channel!: NotificationChannel;

  /** Категория события: points | levels | orders | events. */
  @IsIn([...NOTIFICATION_CATEGORIES])
  category!: NotificationCategory;

  @IsBoolean()
  enabled!: boolean;
}

/** Тело PUT /profile/notification-settings: строки матрицы (1..8). */
export class SaveNotificationSettingsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(NOTIFICATION_CHANNELS.length * NOTIFICATION_CATEGORIES.length)
  @ValidateNested({ each: true })
  @Type(() => NotificationSettingItemDto)
  settings!: NotificationSettingItemDto[];
}

/**
 * ProfileController — HTTP-слой профиля (B-031: modules/).
 *
 *   GET  /api/profile/me            — профиль (B-016: physEdBonus, B-019: призы,
 *                                     B-031: achievements — только полученные,
 *                                     [{code, awardedAt}]; Р3: pdConsent)
 *   GET  /api/profile/achievements  — витрина достижений: весь справочник +
 *                                     achieved/awardedAt/progress (B-031)
 *   GET  /api/profile/points        — история баллов (страница)
 *   GET  /api/profile/orders        — мои заказы
 *   PUT  /api/profile/pd-consent    — фиксация согласия на ПДн (Р3, D10)
 *   GET  /api/profile/notification-settings — настройки уведомлений:
 *                                     полный набор канал×категория (F4/F5)
 *   PUT  /api/profile/notification-settings — сохранить строки настроек (F4/F5)
 */
@ApiTags("profile")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("profile")
export class ProfileController {
  constructor(
    private profileService: ProfileService,
    private notificationSettings: NotificationSettingsService,
  ) {}

  @Get("orders")
  getOrders(@CurrentUser() user: AuthUser) {
    return this.profileService.getOrders(user.id);
  }

  @Get("orders/:id")
  getOrder(
    @Param("id", ParseIntPipe) id: number,
    @CurrentUser() user: AuthUser,
  ) {
    return this.profileService.getOrderById(id, user.id);
  }

  @Get("points")
  getPointsHistory(
    @CurrentUser("id") userId: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    return this.profileService.getPoints(
      userId,
      Math.max(1, Number(page) || 1),
      Math.min(50, Math.max(1, Number(limit) || 10)),
    );
  }

  @Get("me")
  getMe(@CurrentUser("id") userId: string) {
    return this.profileService.getMe(userId);
  }

  /**
   * Р3 (F-133, D10): фиксация согласия на обработку персональных данных
   * нижней плашкой при первом входе. Факт: дата + версия + источник.
   */
  @Put("pd-consent")
  @ApiOperation({ summary: "Зафиксировать согласие на обработку ПДн (D10)" })
  acceptPdConsent(
    @CurrentUser("id") userId: string,
    @Body() dto: AcceptPdConsentDto,
  ) {
    return this.profileService.acceptPdConsent(userId, dto.version, dto.source);
  }

  /**
   * Аудит apps-user-site (F4/F5, UX-спека §6.3): настройки уведомлений
   * живут в профиле на сервере, а не в localStorage браузера. Полный
   * набор канал×категория (8 строк); отсутствующие строки при первом
   * чтении создаются дефолтами (email=true, push=false).
   */
  @Get("notification-settings")
  @ApiOperation({
    summary: "Настройки уведомлений: полный набор канал×категория (F4/F5)",
  })
  getNotificationSettings(@CurrentUser("id") userId: string) {
    return this.notificationSettings.getAll(userId);
  }

  /**
   * PUT — upsert присланных строк матрицы. Посторонние канал/категория
   * и дубликаты пар — 400 (B-204: код отказывает быстро, БД — последняя
   * линия обороны). Ответ — весь набор после сохранения.
   */
  @Put("notification-settings")
  @ApiOperation({ summary: "Сохранить настройки уведомлений (F4/F5)" })
  saveNotificationSettings(
    @CurrentUser("id") userId: string,
    @Body() dto: SaveNotificationSettingsDto,
  ) {
    return this.notificationSettings.saveAll(userId, dto.settings);
  }

  // B-031: витрина достижений — справочник витрины вынесен из /me в отдельный
  // эндпоинт (статичные данные не должны дублироваться в каждом ответе
  // профиля); вкладка «Достижения» грузит его лениво.
  @Get("achievements")
  getAchievementsShowcase(@CurrentUser("id") userId: string) {
    return this.profileService.getAchievementsShowcase(userId);
  }
}
