/**
 * ShopItemsRepositoryPort — порт репозитория товаров магазина (B-025).
 *
 * ПОСЛЕ ЭТАПА 3 (миграция этапов 1–3 пакета Э4–7, D16):
 *   • остаток товара живёт НА ВАРИАНТАХ (ShopItemVariant.stock);
 *     ShopItemRow.stock — ВЫВОДИМОЕ поле = SUM(variant.stock) активных
 *     вариантов (контракт фронта не изменился);
 *   • списание/возврат остатков — ПО ВАРИАНТУ (variantId), атомарно
 *     в транзакции UnitOfWork с guard-условием «stock ≥ qty»;
 *   • каталог отдаёт варианты с размерами и остатками — фронт выбирает
 *     вариант в корзине (checkout шлёт variantId).
 */

/** Вариант товара (размер × цвет × остаток) — строка каталога после Э3. */
export interface ShopItemVariantRow {
  id: number;
  sizeId: number;
  sizeCode: string;
  sizeName: string;
  /** Р1: цвет варианта — null, если у товара выбора цвета нет. */
  colorId: number | null;
  colorCode: string | null;
  colorName: string | null;
  /** HEX из справочника — фронт рисует цветные точки-чипсы. */
  colorHex: string | null;
  sku: string | null;
  stock: number;
  isActive: boolean;
  sortOrder: number;
}

export interface ShopItemRow {
  id: number;
  name: string;
  description: string | null;
  price: number;
  image: string | null;
  points: number;
  /** ВЫВОДИМОЕ (Э3): сумма остатков активных вариантов. */
  stock: number;
  categoryId: number | null;
  categoryName: string | null;
  /** Э3: варианты с размерами и остатками (выбор варианта в корзине). */
  variants: ShopItemVariantRow[];
}

export interface CreateVariantData {
  sizeId: number;
  /** Р1: цвет варианта (null = без цвета). */
  colorId?: number | null;
  stock?: number;
  sku?: string | null;
  sortOrder?: number;
}

export interface CreateShopItemData {
  name: string;
  description?: string | null;
  price: number;
  image?: string | null;
  points: number;
  categoryId?: number | null;
  /** Э3: варианты (пусто = будет создан вариант «без размера» со stock 0). */
  variants?: CreateVariantData[];
}

export interface UpdateShopItemData {
  name?: string;
  description?: string | null;
  price?: number;
  image?: string | null;
  points?: number;
  categoryId?: number | null;
  /** Э3 (D18): полная замена набора вариантов (операция админа). */
  variants?: CreateVariantData[];
}

export interface VariantReservation {
  variantId: number;
  quantity: number;
}

/** Пара «строка каталога + конкретный вариант» (для checkout). */
export interface VariantWithContext {
  item: ShopItemRow;
  variant: ShopItemVariantRow;
}

export interface ShopItemsRepositoryPort {
  findAll(): Promise<ShopItemRow[]>;
  findById(id: number): Promise<ShopItemRow | null>;
  findByIds(ids: number[]): Promise<ShopItemRow[]>;
  /**
   * Э3 (D16): вариант + его товар (снапшоты checkout: имя/картинка/цена
   * товара + подпись размера варианта). null — варианта нет/неактивен.
   */
  findVariantById(variantId: number): Promise<VariantWithContext | null>;
  /**
   * Э3 (D16): декремент остатков ВАРИАНТОВ в транзакции. Guard
   * «stock ≥ qty»: нехватка → 0 строк → ConflictDomainError, откат tx.
   */
  decrementVariantStock(items: VariantReservation[]): Promise<void>;
  /** Э3: возврат остатков по вариантам (отмена/возврат заказа). */
  restoreVariantStock(items: VariantReservation[]): Promise<void>;
  create(data: CreateShopItemData): Promise<ShopItemRow>;
  update(id: number, data: UpdateShopItemData): Promise<ShopItemRow | null>;
  remove(id: number): Promise<void>;
}
