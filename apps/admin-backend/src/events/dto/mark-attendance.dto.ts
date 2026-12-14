import { ArrayMinSize, IsArray, IsInt } from 'class-validator'

export class MarkAttendanceDto {
  /** ID registrations, которые посетили мероприятие */
  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  registrationIds!: number[]
}
