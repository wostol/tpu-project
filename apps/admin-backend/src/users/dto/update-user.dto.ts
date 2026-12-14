import {
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator'

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  firstName?: string

  @IsOptional()
  @IsString()
  @MaxLength(150)
  lastName?: string

  @IsOptional()
  @IsString()
  @MaxLength(150)
  middleName?: string

  @IsOptional()
  @IsString()
  @MaxLength(150)
  username?: string

  @IsOptional()
  @IsString()
  @MaxLength(254)
  email?: string

  @IsOptional()
  @IsString()
  @MaxLength(50)
  group?: string

  @IsOptional()
  @IsString()
  @MaxLength(100)
  faculty?: string

  @IsOptional()
  @IsString()
  @MaxLength(20)
  role?: string

  @IsOptional()
  @IsInt()
  @Min(0)
  totalPoints?: number
}
