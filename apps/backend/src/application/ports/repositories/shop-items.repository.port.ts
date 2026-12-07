/**
 * ShopItemsRepositoryPort — порт репозитория товаров магазина (B-025).
 */

export interface ShopItemRow {
  id: number;
  name: string;
  description: string | null;
  price: number;
  image: string | null;
  points: number;
  stock: number;
  categoryId: number | null;
  categoryName: string | null;
}

export interface CreateShopItemData {
  name: string;
  description?: string | null;
  price: number;
  image?: string | null;
  points: number;
  stock?: number;
  categoryId?: number | null;
}

export interface UpdateShopItemData {
  name?: string;
  description?: string | null;
  price?: number;
  image?: string | null;
  points?: number;
  stock?: number;
  categoryId?: number | null;
}

export interface StockReservation {
  productId: number;
  quantity: number;
}

export interface ShopItemsRepositoryPort {
  findAll(): Promise<ShopItemRow[]>;
  findById(id: number): Promise<ShopItemRow | null>;
  findByIds(ids: number[]): Promise<ShopItemRow[]>;
  /**
   * B-021: декремент остатков в транзакции. Бросает доменную ошибку
   * при недостатке на складе.
   */
  decrementStock(items: StockReservation[]): Promise<void>;
  /** Возврат остатков (отмена заказа). */
  restoreStock(items: StockReservation[]): Promise<void>;
  create(data: CreateShopItemData): Promise<ShopItemRow>;
  update(id: number, data: UpdateShopItemData): Promise<ShopItemRow | null>;
  remove(id: number): Promise<void>;
}
