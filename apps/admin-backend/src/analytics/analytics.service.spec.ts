import { Test, type TestingModule } from '@nestjs/testing'
import { AnalyticsService } from './analytics.service'
import { PrismaService } from '../prisma/prisma.service'

describe('AnalyticsService', () => {
  let service: AnalyticsService
  let prisma: any

  beforeEach(async () => {
    prisma = {
      eventStatus: { findMany: jest.fn() },
      orderStatus: { findMany: jest.fn() },
      user: { count: jest.fn() },
      event: { count: jest.fn(), groupBy: jest.fn() },
      order: { count: jest.fn(), groupBy: jest.fn() },
      shopItem: { count: jest.fn() },
      pointsHistory: { aggregate: jest.fn() },
      eventRegistration: { count: jest.fn() },
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AnalyticsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile()

    service = module.get<AnalyticsService>(AnalyticsService)
  })

  it('overview — возвращает totals + распределения', async () => {
    prisma.user.count
      .mockResolvedValueOnce(100)  // all users
      .mockResolvedValueOnce(5)    // admins
    prisma.event.count.mockResolvedValue(20)
    prisma.order.count.mockResolvedValue(50)
    prisma.shopItem.count.mockResolvedValue(10)
    prisma.pointsHistory.aggregate.mockResolvedValue({ _sum: { points: 5000 } })
    prisma.eventStatus.findMany.mockResolvedValue([{ code: 'published', _count: { events: 15 } }])
    prisma.orderStatus.findMany.mockResolvedValue([{ code: 'completed', _count: { orders: 45 } }])

    const result = await service.overview()

    expect(result.totals.users).toBe(100)
    expect(result.totals.admins).toBe(5)
    expect(result.totals.events).toBe(20)
    expect(result.totals.pointsAwarded).toBe(5000)
    expect(result.eventsByStatus.published).toBe(15)
    expect(result.ordersByStatus.completed).toBe(45)
  })

  it('topUsers — ограничивает limit до 100', async () => {
    prisma.user.findMany = jest.fn().mockResolvedValue([])
    await service.topUsers(500)
    expect(prisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 100 }),
    )
  })

  it('recent — ограничивает days до 90', async () => {
    prisma.user.count.mockResolvedValue(1)
    prisma.event.count.mockResolvedValue(1)
    prisma.order.count.mockResolvedValue(1)
    prisma.eventRegistration.count.mockResolvedValue(1)

    const result = await service.recent(500)
    expect(result.days).toBe(90)
  })
})
