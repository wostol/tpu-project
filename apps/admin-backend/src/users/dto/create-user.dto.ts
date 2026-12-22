import {
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator'

export class CreateUserDto {
  @IsEmail()
  email!: string

  @IsString()
  @MinLength(6)
  @MaxLength(255)
  password!: string

  @IsString()
  @MaxLength(150)
  firstName!: string

  @IsString()
  @MaxLength(150)
  lastName!: string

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
  @MaxLength(50)
  group?: string

  @IsOptional()
  @IsString()
  @MaxLength(100)
  faculty?: string

  @IsOptional()
  @IsString()
  @MaxLength(20)
  role?: string // USER | ADMIN
}
