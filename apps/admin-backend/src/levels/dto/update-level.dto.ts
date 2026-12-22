import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator'

export class UpdateLevelDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string

  @IsOptional()
  @IsInt()
  @Min(0)
  minPoints?: number

  @IsOptional()
  @IsString()
  description?: string

  @IsOptional()
  @IsInt()
  @Min(0)
  bonusPercent?: number

  @IsOptional()
  @IsString()
  prize?: string

  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string
}
