import {
  IsString,
  IsInt,
  IsOptional,
  Min,
  IsBoolean,
  IsArray,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";

/** Э3 (D16): вариант товара = размер × цвет (опционально) + остаток. */
export class VariantInputDto {
  @IsInt()
  sizeId!: number;

  /** Р1: цвет варианта (id справочника Color); null — выбора цвета нет. */
  @IsOptional()
  @IsInt()
  colorId?: number | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;

  @IsOptional()
  @IsString()
  sku?: string | null;
}

/** B-023: создание товара (админ) — Э3: остатки на вариантах. */
export class CreateShopItemDto {
  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsInt()
  @Min(0)
  price!: number;

  @IsOptional()
  @IsString()
  image?: string;

  @IsInt()
  @Min(0)
  points!: number;

  /** B-021: категория (id). */
  @IsOptional()
  @IsInt()
  categoryId?: number;

  /**
   * Э3 (D16): варианты с остатками по размерам. Пусто — будет создан
   * вариант «без размера» со stock 0 (сид задаёт размеры S–XXL + none).
   */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VariantInputDto)
  variants?: VariantInputDto[];
}

/** B-023: обновление товара (админ) — Э3: варианты заменяются целиком. */
export class UpdateShopItemDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  price?: number;

  @IsOptional()
  @IsString()
  image?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  points?: number;

  @IsOptional()
  @IsInt()
  categoryId?: number | null;

  /** Э3 (D18): полная замена набора вариантов (операция админа, в аудит). */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VariantInputDto)
  variants?: VariantInputDto[];
}

/** B-023: категория товара. */
export class CreateShopCategoryDto {
  @IsString()
  name!: string;
}

/** B-017: правило начисления (upsert по паре tier+result). */
export class UpsertScoringRuleDto {
  @IsString()
  tier!: string;

  @IsString()
  result!: string;

  @IsInt()
  @Min(0)
  basePoints!: number;

  @IsBoolean()
  appliesToPhysEd!: boolean;
}
