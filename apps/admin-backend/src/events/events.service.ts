import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import type { CreateEventDto } from './dto/create-event.dto'
import type { UpdateEventDto } from './dto/update-event.dto'

@Injectable()
export class EventsService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const rows = await this.prisma.event.findMany({
      orderBy: { startDate: 'desc' },
      include: { status: true, eventType: true, sport: true, _count: { select: { registrations: true } } },
    })
    return rows.map(eventView)
  }

  async getById(id: number) {
    const event = await this.prisma.event.findUnique({
      where: { id },
      include: { status: true, eventType: true, sport: true, _count: { select: { registrations: true } } },
    })
    if (!event) {
      throw new NotFoundException(`РњРµСЂРѕРїСЂРёСЏС‚РёРµ #${id} РЅРµ РЅР°Р№РґРµРЅРѕ`)
    }
    return eventView(event)
  }

  async create(dto: CreateEventDto) {
    const start = new Date(dto.startDate)
    const end = dto.endDate ? new Date(dto.endDate) : undefined
    if (end && end < start) {
      throw new BadRequestException('endDate РґРѕР»Р¶РµРЅ Р±С‹С‚СЊ Р±РѕР»СЊС€Рµ РёР»Рё СЂР°РІРµРЅ startDate')
    }

    const event = await this.prisma.event.create({
      data: {
        title: dto.title,
        description: dto.description,
        fullDescription: dto.fullDescription,
        eventType: { connect: { code: dto.eventType ?? 'sport' } },
        sport: dto.category ? { connect: { code: dto.category } } : undefined,
        status: { connect: { code: dto.status ?? 'published' } },
        startDate: start,
        endDate: end,
        registrationDeadline: dto.registrationDeadline ? new Date(dto.registrationDeadline) : start,
        participantPoints: dto.participantPoints ?? 0,
        fanPoints: dto.fanPoints ?? 0,
        maxParticipants: dto.maxParticipants,
        location: dto.location ?? '',
        address: dto.address,
        organizer: dto.organizerId ? { connect: { id: dto.organizerId } } : undefined,
      },
    })
    return { id: event.id, message: 'РњРµСЂРѕРїСЂРёСЏС‚РёРµ СЃРѕР·РґР°РЅРѕ' }
  }

  async update(id: number, dto: UpdateEventDto) {
    await this.getById(id)

    const data: Record<string, unknown> = {}
    if (dto.title !== undefined) data.title = dto.title
    if (dto.description !== undefined) data.description = dto.description
    if (dto.fullDescription !== undefined) data.fullDescription = dto.fullDescription
    if (dto.eventType !== undefined) data.eventType = { connect: { code: dto.eventType } }
    if (dto.category !== undefined) data.sport = { connect: { code: dto.category } }
    if (dto.status !== undefined) data.status = { connect: { code: dto.status } }
    if (dto.startDate !== undefined) data.startDate = new Date(dto.startDate)
    if (dto.endDate !== undefined) data.endDate = new Date(dto.endDate)
    if (dto.registrationDeadline !== undefined)
      data.registrationDeadline = new Date(dto.registrationDeadline)
    if (dto.participantPoints !== undefined) data.participantPoints = dto.participantPoints
    if (dto.fanPoints !== undefined) data.fanPoints = dto.fanPoints
    if (dto.maxParticipants !== undefined) data.maxParticipants = dto.maxParticipants
    if (dto.location !== undefined) data.location = dto.location
    if (dto.address !== undefined) data.address = dto.address
    if (dto.organizerId !== undefined) data.organizer = { connect: { id: dto.organizerId } }

    return eventView(await this.prisma.event.update({
      where: { id }, data, include: { status: true, sport: true, eventType: true },
    }))
  }

  async delete(id: number) {
    await this.getById(id)
    await this.prisma.event.delete({ where: { id } })
    return { id, deleted: true }
  }

  async setStatus(id: number, status: string) {
    await this.getById(id)
    return eventView(await this.prisma.event.update({
      where: { id },
      include: { status: true, sport: true, eventType: true },
      data: { status: { connect: { code: status } } },
    }))
  }

  // ===========================================================================
  // /events/:id/persons вЂ” СѓС‡Р°СЃС‚РЅРёРєРё РјРµСЂРѕРїСЂРёСЏС‚РёСЏ
  // ===========================================================================

  /**
   * GET /events/:id/persons
   * Р’РѕР·РІСЂР°С‰Р°РµС‚ СЃРїРёСЃРѕРє Р·Р°СЂРµРіРёСЃС‚СЂРёСЂРѕРІР°РЅРЅС‹С… СѓС‡Р°СЃС‚РЅРёРєРѕРІ СЃ РґР°РЅРЅС‹РјРё РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ.
   * Р¤РѕСЂРјР°С‚: { success: true, count: N, persons: [...] }
   */
  async getPersons(id: number) {
    const event = await this.getById(id)

    const registrations = await this.prisma.eventRegistration.findMany({
      where: { eventId: event.id },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            username: true,
            totalPoints: true,
          },
        },
      },
      orderBy: { registeredAt: 'desc' },
    })

    const persons = registrations.map((reg) => ({
      id: reg.user.id,
      email: reg.user.email,
      firstName: reg.user.firstName,
      lastName: reg.user.lastName,
      username: reg.user.username,
      totalPoints: reg.user.totalPoints,
      registrationId: reg.id,
      registrationType: reg.registrationType,
      status: reg.status,
      registeredAt: reg.registeredAt,
    }))

    return {
      success: true,
      count: persons.length,
      persons,
    }
  }

  /**
   * POST /events/:id/persons СЃ С‚РµР»РѕРј { userIds: [1, 2, 3] }
   * РћС‚РјРµС‡Р°РµС‚ СѓРєР°Р·Р°РЅРЅС‹С… РїРѕР»СЊР·РѕРІР°С‚РµР»РµР№ РєР°Рє РїСЂРёСЃСѓС‚СЃС‚РІРѕРІР°РІС€РёС… (status='attended')
   * Рё РЅР°С‡РёСЃР»СЏРµС‚ РёРј participantPoints.
   *
   * Р¤РѕСЂРјР°С‚ РѕС‚РІРµС‚Р°: { success: true, message, results: [{userId, points, registered}] }
   */
  async awardPoints(id: number, userIds: string[]) {
    const event = await this.getById(id)

    if (!event.participantPoints) {
      throw new BadRequestException('РЈ РјРµСЂРѕРїСЂРёСЏС‚РёСЏ РЅРµ РЅР°СЃС‚СЂРѕРµРЅС‹ participantPoints')
    }
    if (userIds.length === 0) {
      throw new BadRequestException('userIds РЅРµ РјРѕР¶РµС‚ Р±С‹С‚СЊ РїСѓСЃС‚С‹Рј')
    }

    const registrations = await this.prisma.eventRegistration.findMany({
      where: {
        eventId: event.id,
        userId: { in: userIds },
      },
      include: { user: true },
    })

    const results: { userId: string; points: number; registered: boolean }[] = []

    for (const reg of registrations) {
      await this.prisma.$transaction([
        this.prisma.eventRegistration.update({
          where: { id: reg.id },
          data: { status: 'attended' },
        }),
        this.prisma.user.update({
          where: { id: reg.userId },
          data: { totalPoints: { increment: event.participantPoints } },
        }),
        this.prisma.pointsHistory.create({
          data: {
            userId: reg.userId,
            points: event.participantPoints,
            reason: `РџРѕСЃРµС‰РµРЅРёРµ РјРµСЂРѕРїСЂРёСЏС‚РёСЏ: ${event.title}`,
          },
        }),
      ])

      results.push({
        userId: reg.userId,
        points: event.participantPoints,
        registered: true,
      })
    }

    return {
      success: true,
      message: `РќР°С‡РёСЃР»РµРЅРѕ ${event.participantPoints} Р±Р°Р»Р»РѕРІ ${results.length} СѓС‡Р°СЃС‚РЅРёРєР°Рј`,
      results,
    }
  }
}


function eventView<T extends { status: { code: string }, eventType: { code: string }, sport: { code: string } | null }>(row: T) {
  return { ...row, status: row.status?.code, eventType: row.eventType?.code, category: row.sport?.code }
}
