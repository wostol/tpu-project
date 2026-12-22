import { ApiProperty } from "@nestjs/swagger";

/**
 * B-012: идентификаторы пользователей — UUID (строки).
 */
export class TeamMemberResponseDto {
  @ApiProperty() id!: number;
  @ApiProperty({ type: String, description: "UUID пользователя" })
  userId!: string;
  @ApiProperty() userName!: string;
  @ApiProperty({ enum: ["pending", "approved", "rejected", "left"] })
  status!: "pending" | "approved" | "rejected" | "left";
  @ApiProperty() isCaptain!: boolean;
  @ApiProperty({ description: "ISO-дата вступления" }) joinedAt!: string;
  @ApiProperty({
    required: false,
    nullable: true,
    description: "ISO-дата решения капитана (Э4) — кто одобрил/отклонил",
  })
  decidedAt?: string | null;
}

export class TeamResponseDto {
  @ApiProperty() id!: number;
  @ApiProperty() eventId!: number;
  @ApiProperty() name!: string;
  /** Тумблер набора капитаном (PATCH /teams/:id); фронт читает как
   * `team.isOpen !== false` — старые ответы без поля считаются открытыми. */
  @ApiProperty({ required: false })
  isOpen?: boolean;
  @ApiProperty({ type: String, description: "UUID капитана" })
  captainId!: string;
  @ApiProperty() captainName!: string;
  @ApiProperty() approvedCount!: number;
  @ApiProperty() pendingCount!: number;
  @ApiProperty({ type: [TeamMemberResponseDto] })
  members!: TeamMemberResponseDto[];
  @ApiProperty({
    nullable: true,
    description: "Статус текущего пользователя в команде (если он в ней)",
  })
  myMembership!: { status: string; isCaptain: boolean } | null;
}
