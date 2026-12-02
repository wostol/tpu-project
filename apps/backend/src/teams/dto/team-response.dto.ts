/**
 * TeamResponseDto — то, что отдаётся наружу по команде.
 * myMembership заполняется для текущего пользователя (если он в команде).
 */
export interface TeamMemberResponseDto {
  id: number
  userId: number
  userName: string
  status: 'pending' | 'approved' | 'rejected'
  isCaptain: boolean
  joinedAt: string
}

export interface TeamResponseDto {
  id: number
  eventId: number
  name: string
  captainId: number
  captainName: string
  approvedCount: number
  pendingCount: number
  members: TeamMemberResponseDto[]
  myMembership: { status: string; isCaptain: boolean } | null
}
