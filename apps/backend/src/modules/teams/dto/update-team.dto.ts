import {
  IsBoolean,
  IsOptional,
  IsString,
  IsNotEmpty,
  IsUUID,
  MaxLength,
  MinLength,
} from "class-validator";

/**
 * UpdateTeamDto — тело PATCH /api/teams/:id («Управление командой», §4 ТЗ).
 *
 * Фронт (TeamModals.jsx → teamsStore.updateTeam) шлёт поля по одному,
 * но DTO допускает любое сочетание — пустой патч отклоняется сервисом
 * («нечего менять»):
 *   • { name }      — переименовать команду (3–60, уникально на событии);
 *   • { isOpen }    — открыть/закрыть набор (join при false → 400);
 *   • { captainId } — передать капитанство (UUID утверждённого участника).
 */
export class UpdateTeamDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsBoolean()
  isOpen?: boolean;

  @IsOptional()
  @IsUUID()
  captainId?: string;
}
