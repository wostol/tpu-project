import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator'

export class UpdateOrderDto {
  /** pending | preparing | ready | completed | cancelled */
  @IsOptional()
  @IsString()
  @IsIn(['pending', 'preparing', 'ready', 'completed', 'cancelled'])
  @MaxLength(20)
  status?: string
}
