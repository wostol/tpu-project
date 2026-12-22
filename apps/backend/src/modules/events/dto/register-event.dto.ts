import { IsString, IsIn, IsOptional, IsBoolean } from "class-validator";

/**
 * B-015: DTO регистрации — добавлен флаг капитана
 * (капитан — привилегия участника).
 */
export class RegisterEventDto {
  @IsOptional()
  eventId?: number | string;

  @IsString()
  @IsIn(["participant", "fan"])
  registrationType!: "participant" | "fan";

  /** B-015: запись капитаном (только для participant). */
  @IsOptional()
  @IsBoolean()
  isCaptain?: boolean;
}
