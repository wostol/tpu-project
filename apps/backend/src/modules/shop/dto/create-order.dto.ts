import { Type } from "class-transformer";
import {
  IsArray,
  ArrayNotEmpty,
  IsInt,
  IsUUID,
  MaxLength,
  Min,
  ValidateNested,
  IsOptional,
} from "class-validator";

/** Одна позиция корзины ПОСЛЕ Э3 (D16): товар × вариант (размер). */
export class OrderItemInputDto {
  /** Идентификатор ВАРИАНТА товара (ShopItemVariant.id) — из каталога. */
  @IsInt()
  variantId!: number;

  @IsInt()
  @Min(1)
  quantity!: number;
}

/**
 * Тело POST /api/shop/checkout ПОСЛЕ Э5 (D17): корзина вариантов +
 * ОБЯЗАТЕЛЬНАЯ точка выдачи (выбор на фронте до подтверждения).
 */
export class CreateOrderDto {
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => OrderItemInputDto)
  items!: OrderItemInputDto[];

  /** Э5 (D17): активная точка выдачи (список — GET /api/shop/pickup-points). */
  @IsInt()
  pickupPointId!: number;

  /** Аудит корзины (§6): ключ идемпотентности. Повтор запроса с тем же
   *  ключом не создаёт второй заказ и не списывает баллы повторно —
   *  сервер возвращает уже оформленный. UUID генерирует клиент. */
  @IsOptional()
  @IsUUID()
  @MaxLength(64)
  idempotencyKey?: string;
}

/** Отклик GET /api/shop/pickup-points (Э5, D17). */
export class PickupPointDto {
  @IsOptional()
  @IsInt()
  id?: number;
}
