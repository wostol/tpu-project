import { IsString, IsInt, IsOptional, Min, IsBoolean } from "class-validator";

/** B-023: создание товара (админ). */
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

  /** B-021: остаток на складе. */
  @IsOptional()
  @IsInt()
  @Min(0)
  stock?: number;

  /** B-021: категория (id). */
  @IsOptional()
  @IsInt()
  categoryId?: number;
}

/** B-023: обновление товара (админ). */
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
  @Min(0)
  stock?: number;

  @IsOptional()
  @IsInt()
  categoryId?: number | null;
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
