import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import type { Team, TeamMember, User } from '@prisma/client'
import type { TeamResponseDto, TeamMemberResponseDto } from './dto/team-response.dto'
import type { AuthUser } from '../common/interfaces/auth-user.interface'

/**
 * TeamsService — бизнес-логика команд.
 *
 * Функция: регистрация команды с капитаном + одобрение заявок.
 *   - createTeam: капитан создаёт команду → авто-одобрен как участник +
 *     isCaptain, и авто-регистрируется на мероприятие (participant).
 *   - joinTeam: пользователь подаёт заявку (pending).
 *   - approveMember / rejectMember: капитан одобряет (→ approved +
 *     авто-регистрация на мероприятие) / отклоняет.
 *   - leaveTeam: участник выходит; капитан — распускает команду.
 *   - listMy: команды текущего пользователя (для вкладки «Мои команды»).
 */
type TeamWithRelations = Team & {
  captain: Pick<User, 'id' | 'firstName' | 'lastName' | 'username'>
  members: (TeamMember & { user: Pick<User, 'id' | 'firstName' | 'lastName' | 'username'> })[]
}

function userName(u: Pick<User, 'firstName' | 'lastName' | 'username'>): string {
  const parts = [u.lastName, u.firstName].filter(Boolean)
  return parts.length ? parts.join(' ') : u.username || 'Пользователь'
}

@Injectable()
export class TeamsService {
  constructor(private readonly prisma: PrismaService) {}

  private include() {
    return {
      captain: { select: { id: true, firstName: true, lastName: true, username: true } },
      members: {
        orderBy: [{ isCaptain: 'desc' }, { joinedAt: 'asc' }],
        include: {
          user: { select: { id: true, firstName: true, lastName: true, username: true } },
        },
      },
    } as const
  }

  private toResponse(team: TeamWithRelations, currentUserId: number | null): TeamResponseDto {
    const members: TeamMemberResponseDto[] = team.members.map((m) => ({
      id: m.id,
      userId: m.userId,
      userName: userName(m.user),
      status: m.status as TeamMemberResponseDto['status'],
      isCaptain: m.isCaptain,
      joinedAt: m.joinedAt.toISOString(),
    }))
    const mine = currentUserId ? members.find((m) => m.userId === currentUserId) : undefined
    return {
      id: team.id,
      eventId: team.eventId,
      name: team.name,
      captainId: team.captainId,
      captainName: userName(team.captain),
      approvedCount: members.filter((m) => m.status === 'approved').length,
      pendingCount: members.filter((m) => m.status === 'pending').length,
      members,
      myMembership: mine ? { status: mine.status, isCaptain: mine.isCaptain } : null,
    }
  }

  async listForEvent(eventId: number, currentUser: AuthUser | null): Promise<TeamResponseDto[]> {
    const teams = await this.prisma.team.findMany({
      where: { eventId },
      orderBy: { createdAt: 'asc' },
      include: this.include(),
    })
    return teams.map((t) => this.toResponse(t, currentUser?.id ?? null))
  }

  /**
   * Команды текущего пользователя (где он капитан или участник, не rejected).
   * Для вкладки «Мои команды» в профиле: капитан видит pending-заявки.
   * Добавляет eventTitle — название мероприятия, к которому привязана команда.
   */
  async listMy(currentUser: AuthUser): Promise<(TeamResponseDto & { eventTitle: string })[]> {
    const teams = await this.prisma.team.findMany({
      where: {
        OR: [
          { captainId: currentUser.id },
          { members: { some: { userId: currentUser.id, status: { not: 'rejected' } } } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        event: { select: { id: true, title: true } },
        ...this.include(),
      },
    })
    return teams.map((t) => ({
      ...this.toResponse(t as TeamWithRelations, currentUser.id),
      eventTitle: t.event.title,
    }))
  }

  async createTeam(eventId: number, captain: AuthUser, name: string): Promise<TeamResponseDto> {
    const event = await this.prisma.event.findUnique({ where: { id: eventId }, select: { id: true } })
    if (!event) throw new NotFoundException('Мероприятие не найдено')

    const existingCaptain = await this.prisma.teamMember.findFirst({
      where: { userId: captain.id, team: { eventId }, isCaptain: true },
    })
    if (existingCaptain) throw new BadRequestException('Вы уже капитан команды на этом мероприятии')

    const team = await this.prisma.$transaction(async (tx) => {
      const created = await tx.team.create({
        data: {
          eventId,
          name,
          captainId: captain.id,
          members: { create: { userId: captain.id, status: 'approved', isCaptain: true } },
        },
      })
      await tx.eventRegistration.upsert({
        where: { userId_eventId: { userId: captain.id, eventId } },
        update: { registrationType: 'participant', status: 'registered' },
        create: { userId: captain.id, eventId, registrationType: 'participant', status: 'registered' },
      })
      return created
    })

    const fresh = await this.prisma.team.findUnique({ where: { id: team.id }, include: this.include() })
    return this.toResponse(fresh as TeamWithRelations, captain.id)
  }

  async joinTeam(teamId: number, user: AuthUser): Promise<TeamResponseDto> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: this.include(),
    })
    if (!team) throw new NotFoundException('Команда не найдена')

    const existing = team.members.find((m) => m.userId === user.id)
    if (existing) {
      if (existing.status === 'rejected') {
        await this.prisma.teamMember.update({ where: { id: existing.id }, data: { status: 'pending' } })
      } else {
        throw new BadRequestException('Вы уже в этой команде')
      }
    } else {
      const reg = await this.prisma.eventRegistration.findUnique({
        where: { userId_eventId: { userId: user.id, eventId: team.eventId } },
      })
      if (reg) throw new BadRequestException('Вы уже зарегистрированы на это мероприятие индивидуально')

      await this.prisma.teamMember.create({
        data: { teamId, userId: user.id, status: 'pending', isCaptain: false },
      })
    }

    const fresh = await this.prisma.team.findUnique({ where: { id: teamId }, include: this.include() })
    return this.toResponse(fresh as TeamWithRelations, user.id)
  }

  async setMemberStatus(teamId: number, targetUserId: number, captain: AuthUser, status: 'approved' | 'rejected'): Promise<TeamResponseDto> {
    const team = await this.prisma.team.findUnique({ where: { id: teamId }, select: { id: true, captainId: true, eventId: true } })
    if (!team) throw new NotFoundException('Команда не найдена')
    if (team.captainId !== captain.id) throw new ForbiddenException('Управлять заявками может только капитан')

    const member = await this.prisma.teamMember.findUnique({ where: { teamId_userId: { teamId, userId: targetUserId } } })
    if (!member) throw new NotFoundException('Заявка не найдена')
    if (status === 'approved' && member.status === 'approved') throw new BadRequestException('Участник уже одобрен')

    await this.prisma.$transaction(async (tx) => {
      await tx.teamMember.update({ where: { id: member.id }, data: { status } })
      if (status === 'approved') {
        await tx.eventRegistration.upsert({
          where: { userId_eventId: { userId: targetUserId, eventId: team.eventId } },
          update: { registrationType: 'participant', status: 'registered' },
          create: { userId: targetUserId, eventId: team.eventId, registrationType: 'participant', status: 'registered' },
        })
      }
    })

    const fresh = await this.prisma.team.findUnique({ where: { id: teamId }, include: this.include() })
    return this.toResponse(fresh as TeamWithRelations, captain.id)
  }

  async leaveTeam(teamId: number, user: AuthUser): Promise<{ ok: true; deleted?: boolean }> {
    const team = await this.prisma.team.findUnique({ where: { id: teamId }, select: { id: true, captainId: true, eventId: true } })
    if (!team) throw new NotFoundException('Команда не найдена')

    if (team.captainId === user.id) {
      const memberUserIds = await this.prisma.teamMember.findMany({ where: { teamId }, select: { userId: true } })
      await this.prisma.$transaction(async (tx) => {
        await tx.team.delete({ where: { id: teamId } }) // cascade: members
        for (const m of memberUserIds) {
          await tx.eventRegistration.deleteMany({ where: { userId: m.userId, eventId: team.eventId } })
        }
      })
      return { ok: true, deleted: true }
    }

    const member = await this.prisma.teamMember.findUnique({ where: { teamId_userId: { teamId, userId: user.id } } })
    if (!member) throw new NotFoundException('Вы не в этой команде')

    await this.prisma.$transaction(async (tx) => {
      await tx.teamMember.delete({ where: { id: member.id } })
      if (member.status === 'approved') {
        await tx.eventRegistration.deleteMany({ where: { userId: user.id, eventId: team.eventId } })
      }
    })
    return { ok: true }
  }
}
