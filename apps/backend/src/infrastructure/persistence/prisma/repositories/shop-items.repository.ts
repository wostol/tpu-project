import { Inject, Injectable } from "@nestjs/common";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import { ConflictDomainError } from "../../../../domain/shared/domain-error";
import type {
  ShopItemsRepositoryPort,
  ShopItemRow,
  CreateShopItemData,
  UpdateShopItemData,
  StockReservation,
} from "../../../../application/ports/repositories/shop-items.repository.port";
import type { ShopItem, ShopCategory } from "@prisma/client";

type ShopItemWithCategory = ShopItem & { category: ShopCategory | null };

/**
 * PrismaShopItemsRepository — реализация ShopItemsRepositoryPort (B-025).
 * B-021: остатки декрементируются только здесь, атомарно
 * (UPDATE ... WHERE stock >= qty через необработанный запрос недоступен
 * для SQLite-совместимости, поэтому проверка + декремент в транзакции
 * UnitOfWork; уникальность обеспечения — уровень изоляции транзакции).
 */
@Injectable()
export class PrismaShopItemsRepository implements ShopItemsRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  async findAll(): Promise<ShopItemRow[]> {
    const items = await this.db.shopItem.findMany({
      include: { category: true },
      orderBy: { id: "asc" },
    });
    return items.map(this.toRow);
  }

  async findById(id: number): Promise<ShopItemRow | null> {
    const item = await this.db.shopItem.findUnique({
      where: { id },
      include: { category: true },
    });
    return item ? this.toRow(item) : null;
  }

  async findByIds(ids: number[]): Promise<ShopItemRow[]> {
    if (ids.length === 0) return [];
    const items = await this.db.shopItem.findMany({
      where: { id: { in: ids } },
      include: { category: true },
    });
    return items.map(this.toRow);
  }

  async decrementStock(items: StockReservation[]): Promise<void> {
    for (const { productId, quantity } of items) {
      // Декремент с guard-условием: затрагивается 0 строк при нехватке.
      const result = await this.db.shopItem.updateMany({
        where: { id: productId, stock: { gte: quantity } },
        data: { stock: { decrement: quantity } },
      });
      if (result.count === 0) {
        const item = await this.db.shopItem.findUnique({
          where: { id: productId },
        });
        throw new ConflictDomainError(
          `Недостаточно товара «${item?.name ?? productId}» на складе (в наличии: ${item?.stock ?? 0}, нужно: ${quantity})`,
        );
      }
    }
  }

  async restoreStock(items: StockReservation[]): Promise<void> {
    for (const { productId, quantity } of items) {
      await this.db.shopItem.update({
        where: { id: productId },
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
        stock: data.stock ?? 0,
        categoryId: data.categoryId ?? null,
      },
      include: { category: true },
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
        ...(data.stock != null && { stock: data.stock }),
        ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
      },
      include: { category: true },
    });
    return this.toRow(item);
  }

  async remove(id: number): Promise<void> {
    await this.db.shopItem.delete({ where: { id } });
  }

  private toRow(item: ShopItemWithCategory): ShopItemRow {
    return {
      id: item.id,
      name: item.name,
      description: item.description,
      price: item.price,
      image: item.image,
      points: item.points,
      stock: item.stock,
      categoryId: item.categoryId,
      categoryName: item.category?.name ?? null,
    };
  }
}
