import { Injectable } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Сводная статистика: totalUsers / events / orders / shopItems / pointsAwarded,
   * распределения по статусам.
   */
  async overview() {
    const [
      usersCount,
      adminsCount,
      eventsCount,
      ordersCount,
      shopItemsCount,
      pointsAwarded,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: 'ADMIN' } }),
      this.prisma.event.count(),
      this.prisma.order.count(),
      this.prisma.shopItem.count(),
      this.prisma.pointsHistory.aggregate({ _sum: { points: true } }),
    ])

    const eventsByStatus = await this.prisma.event.groupBy({
      by: ['status'],
      _count: true,
    })

    const ordersByStatus = await this.prisma.order.groupBy({
      by: ['status'],
      _count: true,
    })

    return {
      totals: {
        users: usersCount,
        admins: adminsCount,
        events: eventsCount,
        orders: ordersCount,
        shopItems: shopItemsCount,
        pointsAwarded: pointsAwarded._sum.points ?? 0,
      },
      eventsByStatus: this.toObject(eventsByStatus),
      ordersByStatus: this.toObject(ordersByStatus),
    }
  }

  /** Топ-N пользователей по totalPoints */
  async topUsers(limit = 10) {
    const safeLimit = Math.min(Math.max(1, limit), 100)
    return this.prisma.user.findMany({
      orderBy: { totalPoints: 'desc' },
      take: safeLimit,
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        username: true,
        role: true,
        totalPoints: true,
      },
    })
  }

  /** Мероприятия с количеством регистраций */
  async eventsSummary() {
    const events = await this.prisma.event.findMany({
      select: {
        id: true,
        title: true,
        status: true,
        startDate: true,
        maxParticipants: true,
        participantPoints: true,
        _count: { select: { registrations: true } },
      },
      orderBy: { startDate: 'desc' },
    })
    return events
  }

  /** Активность за последние N дней */
  async recent(days = 7) {
    const safeDays = Math.min(Math.max(1, days), 90)
    const since = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000)

    const [newUsers, newEvents, newOrders, newRegs] = await Promise.all([
      this.prisma.user.count({ where: { createdAt: { gt: since } } }),
      this.prisma.event.count({ where: { createdAt: { gt: since } } }),
      this.prisma.order.count({ where: { createdAt: { gt: since } } }),
      this.prisma.eventRegistration.count({ where: { registeredAt: { gt: since } } }),
    ])

    return {
      since: since.toISOString(),
      days: safeDays,
      newUsers,
      newEvents,
      newOrders,
      newRegistrations: newRegs,
    }
  }

  private toObject(rows: { status: string; _count: number }[]): Record<string, number> {
    const out: Record<string, number> = {}
    for (const row of rows) {
      out[row.status] = row._count
    }
    return out
  }
}
