import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator'

export class CreateShopItemDto {
  @IsString()
  @MaxLength(200)
  name!: string

  @IsOptional()
  @IsString()
  description?: string

  @IsInt()
  @Min(0)
  price!: number

  @IsOptional()
  @IsString()
  @MaxLength(255)
  image?: string

  @IsOptional()
  @IsInt()
  @Min(0)
  points?: number
}
