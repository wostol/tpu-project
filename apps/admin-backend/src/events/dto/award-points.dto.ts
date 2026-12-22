import { ArrayMinSize, IsArray, IsString } from 'class-validator'

/**
 * DTO для начисления баллов участникам мероприятия.
 * Фронт отправляет { userIds: [1, 2, 3] } — массив ID пользователей,
 * которые присутствовали на мероприятии.
 *
 * Бэкенд находит регистрации этих пользователей на мероприятие,
 * отмечает их как attended и начисляет participantPoints.
 */
export class AwardPointsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  userIds!: string[]
}
