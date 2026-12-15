import { Inject, Injectable } from "@nestjs/common";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import { ConflictDomainError } from "../../../../domain/shared/domain-error";
import type {
  ShopItemsRepositoryPort,
  ShopItemRow,
  ShopItemVariantRow,
  CreateShopItemData,
  UpdateShopItemData,
  VariantReservation,
  VariantWithContext,
} from "../../../../application/ports/repositories/shop-items.repository.port";
import type {
  ShopItem,
  ShopCategory,
  ShopItemVariant,
  Size,
  Color,
} from "@prisma/client";

type ShopItemWithRelations = ShopItem & {
  category: ShopCategory | null;
  variants: Array<ShopItemVariant & { size: Size; color: Color | null }>;
};

/** Include каталога после Э3: варианты + размеры + цвета + категория. */
const includeVariants = {
  category: true,
  variants: { include: { size: true, color: true } },
} as const;

/**
 * PrismaShopItemsRepository — реализация ShopItemsRepositoryPort (B-025).
 *
 * ПОСЛЕ ЭТАПА 3 (D16): остаток живёт НА ВАРИАНТАХ (ShopItemVariant.stock).
 *   • ShopItemRow.stock — выводимое SUM(активных вариантов): контракт
 *     фронта (список товаров с остатком) не изменился;
 *   • списание/возврат — по variantId с guard «stock ≥ qty» (atomic
 *     updateMany в транзакции UoW: нехватка → 0 строк → откат tx);
 *   • create/update принимают набор вариантов (sizeId + stock); товар без
 *     размеров получает вариант «без размера» со stock = заданному.
 */
@Injectable()
export class PrismaShopItemsRepository implements ShopItemsRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  async findAll(): Promise<ShopItemRow[]> {
    const items = await this.db.shopItem.findMany({
      include: includeVariants,
      orderBy: { id: "asc" },
    });
    return items.map((i) => this.toRow(i));
  }

  async findById(id: number): Promise<ShopItemRow | null> {
    const item = await this.db.shopItem.findUnique({
      where: { id },
      include: includeVariants,
    });
    return item ? this.toRow(item) : null;
  }

  async findByIds(ids: number[]): Promise<ShopItemRow[]> {
    if (ids.length === 0) return [];
    const items = await this.db.shopItem.findMany({
      where: { id: { in: ids } },
      include: includeVariants,
    });
    return items.map(this.toRow);
  }

  async findVariantById(variantId: number): Promise<VariantWithContext | null> {
    const variant = await this.db.shopItemVariant.findUnique({
      where: { id: variantId },
      include: { item: { include: includeVariants }, size: true },
    });
    if (!variant || !variant.isActive) return null;
    const row = this.toRow(variant.item);
    const variantRow = row.variants.find((v) => v.id === variant.id);
    if (!variantRow) return null;
    return { item: row, variant: variantRow };
  }

  async decrementVariantStock(items: VariantReservation[]): Promise<void> {
    for (const { variantId, quantity } of items) {
      // Декремент с guard-условием: затрагивается 0 строк при нехватке.
      const result = await this.db.shopItemVariant.updateMany({
        where: { id: variantId, stock: { gte: quantity } },
        data: { stock: { decrement: quantity } },
      });
      if (result.count === 0) {
        const variant = await this.db.shopItemVariant.findUnique({
          where: { id: variantId },
          include: { item: { select: { name: true } }, size: true },
        });
        throw new ConflictDomainError(
          `Недостаточно товара «${variant?.item.name ?? "?"}» (${variant?.size.name ?? "?"}): в наличии ${variant?.stock ?? 0}, нужно: ${quantity}`,
        );
      }
    }
  }

  async restoreVariantStock(items: VariantReservation[]): Promise<void> {
    for (const { variantId, quantity } of items) {
      await this.db.shopItemVariant.update({
        where: { id: variantId },
        data: { stock: { increment: quantity } },
      });
    }
  }

  async create(data: CreateShopItemData): Promise<ShopItemRow> {
    const item = await this.db.shopItem.create({
      data: {
        name: data.name,
        description: data.description ?? null,
        price: data.price,
        image: data.image ?? null,
        points: data.points,
        categoryId: data.categoryId ?? null,
        variants: {
          create: (data.variants ?? []).map((v, idx) => ({
            sizeId: v.sizeId,
            colorId: v.colorId ?? null,
            stock: v.stock ?? 0,
            sku: v.sku ?? null,
            sortOrder: v.sortOrder ?? idx,
          })),
        },
      },
      include: includeVariants,
    });
    return this.toRow(item);
  }

  async update(
    id: number,
    data: UpdateShopItemData,
  ): Promise<ShopItemRow | null> {
    const item = await this.db.shopItem.update({
      where: { id },
      data: {
        ...(data.name != null && { name: data.name }),
        ...(data.description !== undefined && {
          description: data.description,
        }),
        ...(data.price != null && { price: data.price }),
        ...(data.image !== undefined && { image: data.image }),
        ...(data.points != null && { points: data.points }),
        ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
        // Э3 (D18): замена набора вариантов — операция админа; AuditLog
        // пишет контроллер (@Audit), остатки меняются только здесь.
        ...(data.variants !== undefined && {
          variants: {
            deleteMany: {},
            create: data.variants.map((v, idx) => ({
              sizeId: v.sizeId,
              colorId: v.colorId ?? null,
              stock: v.stock ?? 0,
              sku: v.sku ?? null,
              sortOrder: v.sortOrder ?? idx,
            })),
          },
        }),
      },
      include: includeVariants,
    });
    return this.toRow(item);
  }

  async remove(id: number): Promise<void> {
    await this.db.shopItem.delete({ where: { id } });
  }

  private toRow(item: ShopItemWithRelations): ShopItemRow {
    const variants: ShopItemVariantRow[] = item.variants
      .filter((v) => v.isActive)
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((v) => ({
        id: v.id,
        sizeId: v.sizeId,
        sizeCode: v.size.code,
        sizeName: v.size.name,
        colorId: v.colorId,
        colorCode: v.color?.code ?? null,
        colorName: v.color?.name ?? null,
        colorHex: v.color?.hex ?? null,
        sku: v.sku,
        stock: v.stock,
        isActive: v.isActive,
        sortOrder: v.sortOrder,
      }));
    return {
      id: item.id,
      name: item.name,
      description: item.description,
      price: item.price,
      image: item.image,
      points: item.points,
      // Э3: выводимый остаток — сумма активных вариантов.
      stock: variants.reduce((sum, v) => sum + v.stock, 0),
      categoryId: item.categoryId,
      categoryName: item.category?.name ?? null,
      variants,
    };
  }
}
