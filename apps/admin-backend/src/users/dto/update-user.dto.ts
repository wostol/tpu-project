import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator'
import { ApiProperty } from '@nestjs/swagger'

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

  @ApiProperty({
    required: false,
    enum: ['USER', 'ADMIN'],
    description: 'Роль пользователя: USER или ADMIN. Используется для «Снять/Назначить админом».',
  })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  @IsIn(['USER', 'ADMIN'], { message: 'role должен быть USER или ADMIN' })
  role?: string

  @IsOptional()
  @IsInt()
  @Min(0)
  totalPoints?: number
}
