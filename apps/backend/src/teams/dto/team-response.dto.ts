/**
 * TeamResponseDto — то, что отдаётся наружу по команде.
 * КЛАССЫ (не интерфейсы): NestJS Swagger @ApiResponse({ type: [...] })
 * требует значение (класс), а не только тип (интерфейс).
 * myMembership заполняется для текущего пользователя (если он в команде).
 */
export class TeamMemberResponseDto {
  id!: number
  userId!: number
  userName: string
  status: 'pending' | 'approved' | 'rejected'
  isCaptain: boolean
  joinedAt: string
}

export class TeamResponseDto {
  id!: number
  eventId!: number
  name!: string
  captainId!: number
  captainName: string
  approvedCount: number
  pendingCount: number
  members: TeamMemberResponseDto[]
  myMembership: { status: string; isCaptain: boolean } | null
}
