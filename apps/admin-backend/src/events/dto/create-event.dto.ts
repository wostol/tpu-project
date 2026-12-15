import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator'

export class CreateEventDto {
  @IsString()
  @MaxLength(200)
  title!: string

  @IsString()
  description!: string

  @IsOptional()
  @IsString()
  fullDescription?: string

  @IsOptional()
  @IsString()
  @MaxLength(20)
  eventType?: string

  @IsOptional()
  @IsString()
  @MaxLength(50)
  category?: string

  @IsOptional()
  @IsString()
  @MaxLength(20)
  status?: string // draft | published | archived | cancelled

  @IsDateString()
  startDate!: string

  @IsOptional()
  @IsDateString()
  endDate?: string

  @IsOptional()
  @IsDateString()
  registrationDeadline?: string

  @IsOptional()
  @IsInt()
  @Min(0)
  participantPoints?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  fanPoints?: number

  @IsOptional()
  @IsInt()
  @Min(0)
  maxParticipants?: number

  @IsOptional()
  @IsString()
  @MaxLength(200)
  location?: string

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string

  @IsOptional()
  @IsInt()
  @Min(1)
  organizerId?: number
}
