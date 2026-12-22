import { Test, type TestingModule } from '@nestjs/testing'
import { BadRequestException, NotFoundException } from '@nestjs/common'
import { EventsService } from './events.service'
import { PrismaService } from '../prisma/prisma.service'

describe('EventsService', () => {
  let service: EventsService
  let prisma: any

  beforeEach(async () => {
    prisma = {
      event: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      eventRegistration: {
        findMany: jest.fn(),
        update: jest.fn(),
      },
      user: { update: jest.fn() },
      pointsHistory: { create: jest.fn() },
      $transaction: jest.fn((arr) => Promise.all(arr)),
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile()

    service = module.get<EventsService>(EventsService)
  })

  describe('list', () => {
    it('возвращает список с count регистраций', async () => {
      prisma.event.findMany.mockResolvedValue([{ id: 1, _count: { registrations: 5 } }])
      const result = await service.list()
      expect(result[0]._count.registrations).toBe(5)
    })
  })

  describe('create', () => {
    it('бросает 400 если endDate раньше startDate', async () => {
      await expect(service.create({
        title: 'Test', description: 'D', startDate: '2026-01-10',
        endDate: '2026-01-05',
      } as any)).rejects.toThrow(BadRequestException)
    })

    it('создаёт мероприятие', async () => {
      prisma.event.create.mockResolvedValue({ id: 1 })
      const result = await service.create({
        title: 'Test', description: 'D', startDate: '2026-01-10',
      } as any)
      expect(result.id).toBe(1)
    })
  })

  describe('awardPoints', () => {
    it('бросает 400 если participantPoints=0', async () => {
      prisma.event.findUnique.mockResolvedValue({ id: 1, participantPoints: 0 })
      await expect(service.awardPoints(1, ['1'])).rejects.toThrow(BadRequestException)
    })

    it('бросает 400 если userIds пуст', async () => {
      prisma.event.findUnique.mockResolvedValue({ id: 1, participantPoints: 50 })
      await expect(service.awardPoints(1, [])).rejects.toThrow(BadRequestException)
    })

    it('начисляет баллы зарегистрированным участникам', async () => {
      prisma.event.findUnique.mockResolvedValue({ id: 1, title: 'Test', participantPoints: 100 })
      prisma.eventRegistration.findMany.mockResolvedValue([
        { id: 10, userId: '1', user: { id: 1 } },
        { id: 11, userId: '2', user: { id: 2 } },
      ])
      prisma.eventRegistration.update.mockResolvedValue({})
      prisma.user.update.mockResolvedValue({})
      prisma.pointsHistory.create.mockResolvedValue({})

      const result = await service.awardPoints(1, ['1', '2'])

      expect(result.success).toBe(true)
      expect(result.results).toHaveLength(2)
      expect(result.results[0].points).toBe(100)
    })
  })
})
