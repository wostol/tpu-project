import { IsString, IsNotEmpty, MaxLength } from "class-validator";

/**
 * CreateTeamDto — тело POST /api/events/:id/teams.
 * Капитан создаёт команду с названием.
 */
export class CreateTeamDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(60)
  name!: string;
}
