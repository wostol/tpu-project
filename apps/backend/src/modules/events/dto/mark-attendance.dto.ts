import { Type } from "class-transformer";
import {
  IsArray,
  ArrayNotEmpty,
  IsString,
  IsIn,
  IsOptional,
  IsBoolean,
  ValidateNested,
} from "class-validator";

/** B-018: одна запись присутствия в mass-отметке. */
export class AttendanceEntryDto {
  @IsString()
  userId!: string;

  @IsBoolean()
  isPresent!: boolean;

  /** Результат участника: участие / призёр / победитель (ТЗ табл. 19). */
  @IsOptional()
  @IsIn(["participation", "prize", "winner"])
  result?: "participation" | "prize" | "winner";

  /** B-015: назначить капитаном при отметке. */
  @IsOptional()
  @IsBoolean()
  isCaptain?: boolean;

  /** Бонус номинации (+70, ТЗ табл. 19). */
  @IsOptional()
  @IsBoolean()
  hasNomination?: boolean;

  /** Бонус сборной университета (+100, ТЗ табл. 19). */
  @IsOptional()
  @IsBoolean()
  isInUniversityTeam?: boolean;
}

/**
 * B-018: тело POST /api/events/:id/attendance.
 *
 * Auth: ADMIN. Админ отмечает присутствие → система автоматически
 * начисляет баллы (FA.03.01/FA.03.02).
 */
export class MarkAttendanceDto {
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => AttendanceEntryDto)
  attendances!: AttendanceEntryDto[];
}

/** B-023: масштаб мероприятия для матрицы начисления. */
export class UpdateEventTierDto {
  @IsString()
  @IsIn(["dorm", "inst", "univ", "top"])
  tier!: "dorm" | "inst" | "univ" | "top";
}
