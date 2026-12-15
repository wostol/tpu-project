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
} from "@nestjs/common";
import { ApiTags, ApiBearerAuth, ApiOperation } from "@nestjs/swagger";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { RolesGuard } from "../../common/guards/roles.guard";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/decorators/audit.decorator";
import { AuditInterceptor } from "../../common/interceptors/audit.interceptor";
import { Inject } from "@nestjs/common";
import {
  SHOP_ITEMS_REPOSITORY,
  type ShopItemsRepositoryPort,
} from "../../application/ports/repository-tokens";
import { PrismaService } from "../../infrastructure/persistence/prisma/prisma.service";
import {
  CreateShopCategoryDto,
  CreateShopItemDto,
  UpdateShopItemDto,
} from "./dto/admin-shop.dto";

/**
 * ShopAdminController — CRUD магазина для админа (B-021, B-023, ТЗ C.02.05).
 *
 * Товары (с остатками и категориями) и категории. Управление — через
 * Swagger UI / curl (админ-сайта нет — дорожная карта, B-023).
 */
@ApiTags("shop-admin")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(AuditInterceptor)
@Controller("admin/shop")
export class ShopAdminController {
  constructor(
    @Inject(SHOP_ITEMS_REPOSITORY)
    private readonly shopItems: ShopItemsRepositoryPort,
    private readonly prisma: PrismaService,
  ) {}

  // ─── Товары ─────────────────────────────────────────────────────────────

  @Post("items")
  @Roles("ADMIN")
  @Audit("create-shop-item", "ShopItem")
  @ApiOperation({ summary: "Создать товар (B-021: stock + категория)" })
  createItem(@Body() dto: CreateShopItemDto) {
    return this.shopItems.create(dto);
  }

  @Put("items/:id")
  @ApiOperation({ summary: "Изменить товар (B-021/B-023)" })
  @Roles("ADMIN")
  @Audit("update-shop-item", "ShopItem")
  updateItem(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateShopItemDto,
  ) {
    return this.shopItems.update(id, dto);
  }

  @Delete("items/:id")
  @ApiOperation({ summary: "Удалить товар (B-021/B-023)" })
  @Roles("ADMIN")
  @Audit("delete-shop-item", "ShopItem")
  async removeItem(@Param("id", ParseIntPipe) id: number) {
    await this.shopItems.remove(id);
    return { success: true };
  }

  // ─── Размеры (Э3, D16: справочник Size для вариантов) ───────────────────

  @Get("sizes")
  @Roles("ADMIN")
  @ApiOperation({ summary: "Справочник размеров (S–XXL + «без размера»)" })
  listSizes() {
    return this.prisma.size.findMany({
      orderBy: { sortOrder: "asc" },
      select: { id: true, code: true, name: true, kind: true },
    });
  }

  // ─── Категории (B-023, ТЗ C.02.05) ──────────────────────────────────────

  @Get("categories")
  @Roles("ADMIN")
  @ApiOperation({ summary: "Список категорий" })
  listCategories() {
    return this.prisma.shopCategory.findMany({
      include: { _count: { select: { items: true } } },
    });
  }

  @Post("categories")
  @ApiOperation({ summary: "Создать категорию (B-023)" })
  @Roles("ADMIN")
  @Audit("create-shop-category", "ShopCategory")
  createCategory(@Body() dto: CreateShopCategoryDto) {
    return this.prisma.shopCategory.create({ data: { name: dto.name } });
  }

  @Delete("categories/:id")
  @ApiOperation({ summary: "Удалить категорию (B-023)" })
  @Roles("ADMIN")
  @Audit("delete-shop-category", "ShopCategory")
  async removeCategory(@Param("id", ParseIntPipe) id: number) {
    await this.prisma.shopCategory.delete({ where: { id } });
    return { success: true };
  }
}
