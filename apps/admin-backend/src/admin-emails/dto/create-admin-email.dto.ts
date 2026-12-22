import { IsEmail, Matches, MaxLength } from 'class-validator'
import { ApiProperty } from '@nestjs/swagger'

/**
 * DTO для добавления email в whitelist админов.
 * Домен жёстко ограничен @tpu.ru — чтобы нельзя было добавить
 * произвольный внешний адрес.
 */
export class CreateAdminEmailDto {
  @ApiProperty({
    example: 'new.admin@tpu.ru',
    description: 'Email в домене @tpu.ru, который получит вход в админку',
  })
  @IsEmail()
  @MaxLength(254)
  @Matches(/@tpu\.ru$/i, { message: 'Email должен быть в домене @tpu.ru' })
  email!: string
}
