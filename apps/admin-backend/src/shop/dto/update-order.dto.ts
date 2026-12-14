import { IsOptional, IsString, MaxLength } from 'class-validator'

export class UpdateOrderDto {
  /** pending | processing | preparing | ready | completed | cancelled */
  @IsOptional()
  @IsString()
  @MaxLength(20)
  status?: string
}
