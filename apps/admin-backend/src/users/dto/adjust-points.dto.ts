import { IsInt, IsString, MaxLength } from 'class-validator'

export class AdjustPointsDto {
  /** Дельта баллов: положительная — начислить, отрицательная — списать */
  @IsInt()
  delta!: number

  @IsString()
  @MaxLength(255)
  reason!: string
}
