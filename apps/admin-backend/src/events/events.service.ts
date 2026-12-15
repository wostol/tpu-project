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
    return this.prisma.event.findMany({
      orderBy: { startDate: 'desc' },
      include: { _count: { select: { registrations: true } } },
    })
  }

  async getById(id: number) {
    const event = await this.prisma.event.findUnique({
      where: { id },
      include: { _count: { select: { registrations: true } } },
    })
    if (!event) {
      throw new NotFoundException(`Мероприятие #${id} не найдено`)
    }
    return event
  }

  async create(dto: CreateEventDto) {
    const start = new Date(dto.startDate)
    const end = dto.endDate ? new Date(dto.endDate) : undefined
    if (end && end < start) {
      throw new BadRequestException('endDate должен быть больше или равен startDate')
    }

    const event = await this.prisma.event.create({
      data: {
        title: dto.title,
        description: dto.description,
        fullDescription: dto.fullDescription,
        eventType: dto.eventType ?? 'sport',
        category: dto.category,
        status: dto.status ?? 'published',
        startDate: start,
        endDate: end,
        registrationDeadline: new Date(dto.registrationDeadline),
        participantPoints: dto.participantPoints ?? 0,
        fanPoints: dto.fanPoints ?? 0,
        maxParticipants: dto.maxParticipants,
        location: dto.location ?? '',
        address: dto.address,
        organizerId: dto.organizerId,
      },
    })
    return { id: event.id, message: 'Мероприятие создано' }
  }

  async update(id: number, dto: UpdateEventDto) {
    await this.getById(id)

    const data: Record<string, unknown> = {}
    if (dto.title !== undefined) data.title = dto.title
    if (dto.description !== undefined) data.description = dto.description
    if (dto.fullDescription !== undefined) data.fullDescription = dto.fullDescription
    if (dto.eventType !== undefined) data.eventType = dto.eventType
    if (dto.category !== undefined) data.category = dto.category
    if (dto.status !== undefined) data.status = dto.status
    if (dto.startDate !== undefined) data.startDate = new Date(dto.startDate)
    if (dto.endDate !== undefined) data.endDate = new Date(dto.endDate)
    if (dto.registrationDeadline !== undefined)
      data.registrationDeadline = new Date(dto.registrationDeadline)
    if (dto.participantPoints !== undefined) data.participantPoints = dto.participantPoints
    if (dto.fanPoints !== undefined) data.fanPoints = dto.fanPoints
    if (dto.maxParticipants !== undefined) data.maxParticipants = dto.maxParticipants
    if (dto.location !== undefined) data.location = dto.location
    if (dto.address !== undefined) data.address = dto.address
    if (dto.organizerId !== undefined) data.organizerId = dto.organizerId

    return this.prisma.event.update({ where: { id }, data })
  }

  async delete(id: number) {
    await this.getById(id)
    await this.prisma.event.delete({ where: { id } })
    return { id, deleted: true }
  }

  async setStatus(id: number, status: string) {
    await this.getById(id)
    return this.prisma.event.update({
      where: { id },
      data: { status },
    })
  }

  // ===========================================================================
  // /events/:id/persons — участники мероприятия
  // ===========================================================================

  /**
   * GET /events/:id/persons
   * Возвращает список зарегистрированных участников с данными пользователя.
   * Формат: { success: true, count: N, persons: [...] }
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
   * POST /events/:id/persons с телом { userIds: [1, 2, 3] }
   * Отмечает указанных пользователей как присутствовавших (status='attended')
   * и начисляет им participantPoints.
   *
   * Формат ответа: { success: true, message, results: [{userId, points, registered}] }
   */
  async awardPoints(id: number, userIds: number[]) {
    const event = await this.getById(id)

    if (!event.participantPoints) {
      throw new BadRequestException('У мероприятия не настроены participantPoints')
    }
    if (userIds.length === 0) {
      throw new BadRequestException('userIds не может быть пустым')
    }

    const registrations = await this.prisma.eventRegistration.findMany({
      where: {
        eventId: event.id,
        userId: { in: userIds },
      },
      include: { user: true },
    })

    const results: { userId: number; points: number; registered: boolean }[] = []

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
            reason: `Посещение мероприятия: ${event.title}`,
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
      message: `Начислено ${event.participantPoints} баллов ${results.length} участникам`,
      results,
    }
  }
}
