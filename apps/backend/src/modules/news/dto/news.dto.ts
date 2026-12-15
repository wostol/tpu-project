import {
  IsString,
  IsOptional,
  IsIn,
  IsBoolean,
  IsDateString,
  MaxLength,
} from "class-validator";

/**
 * B-202 (Этап Р4): DTO админ-CRUD новостей.
 *
 * NewsPost — тонкий контентный справочник (B-025): без доменных
 * инвариантов, поэтому валидация — только на уровне DTO/HTTP.
 * Статусы: draft | published (CHECK живёт в БД, сид уже использует).
 */
export class CreateNewsDto {
  @IsString()
  @MaxLength(200)
  title!: string;

  /**
   * Slug уникален (UNIQUE в БД). Не задан — генерируется из заголовка
   * транслитерацией (news.service.ts, slugify).
   */
  @IsOptional()
  @IsString()
  @MaxLength(220)
  slug?: string;

  /** Анонс для карточки в ленте мероприятий (D1). */
  @IsString()
  @MaxLength(500)
  excerpt!: string;

  /** Полное тело новости (markdown-подобный текст, рендер фронтом). */
  @IsString()
  body!: string;

  /** Ключ обложки в хранилище (uploads/S3); NULL — фолбэк по стилю ленты. */
  @IsOptional()
  @IsString()
  coverKey?: string | null;

  @IsOptional()
  @IsIn(["draft", "published"])
  status?: "draft" | "published";

  /** Публикация «задним числом»: дата в прошлом/будущем. */
  @IsOptional()
  @IsDateString()
  publishedAt?: string;

  /** Закреплённая новость — сверху ленты (D1). */
  @IsOptional()
  @IsBoolean()
  pinned?: boolean;
}

/** B-202: обновление новости (частичное, PATCH-семантика через PUT). */
export class UpdateNewsDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(220)
  slug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  excerpt?: string;

  @IsOptional()
  @IsString()
  body?: string;

  @IsOptional()
  @IsString()
  coverKey?: string | null;

  @IsOptional()
  @IsIn(["draft", "published"])
  status?: "draft" | "published";

  @IsOptional()
  @IsDateString()
  publishedAt?: string | null;

  @IsOptional()
  @IsBoolean()
  pinned?: boolean;
}
