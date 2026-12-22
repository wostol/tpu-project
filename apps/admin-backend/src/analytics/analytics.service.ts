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
      this.prisma.user.count({ where: { role: { code: 'ADMIN' } } }),
      this.prisma.event.count(),
      this.prisma.order.count(),
      this.prisma.shopItem.count(),
      this.prisma.pointsHistory.aggregate({ _sum: { points: true } }),
    ])

    const [eventsByStatus, ordersByStatus] = await Promise.all([
      this.prisma.eventStatus.findMany({ include: { _count: { select: { events: true } } } }),
      this.prisma.orderStatus.findMany({ include: { _count: { select: { orders: true } } } }),
    ])

    return {
      totals: {
        users: usersCount,
        admins: adminsCount,
        events: eventsCount,
        orders: ordersCount,
        shopItems: shopItemsCount,
        pointsAwarded: pointsAwarded._sum.points ?? 0,
      },
      eventsByStatus: Object.fromEntries(eventsByStatus.map(s => [s.code, s._count.events])),
      ordersByStatus: Object.fromEntries(ordersByStatus.map(s => [s.code, s._count.orders])),
    }
  }

  /** Топ-N пользователей по totalPoints */
  async topUsers(limit = 10) {
    const safeLimit = Math.min(Math.max(1, limit), 100)
    const users = await this.prisma.user.findMany({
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
    return users.map(u => ({ ...u, role: u.role.code }))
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
    return events.map(e => ({ ...e, status: e.status.code }))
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

}
