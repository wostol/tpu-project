import { Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import type { UpdateOrderDto } from './dto/update-order.dto'

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const rows = await this.prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        status: true,
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            username: true,
          },
        },
        items: true,
      },
    })
    return rows.map(o => ({ ...o, status: o.status.code }))
  }

  async getById(id: number) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        status: true,
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            username: true,
          },
        },
        items: true,
      },
    })
    if (!order) {
      throw new NotFoundException(`Заказ #${id} не найден`)
    }
    return { ...order, status: order.status.code }
  }

  async update(id: number, dto: UpdateOrderDto) {
    await this.getById(id)

    const data: Record<string, unknown> = {}
    if (dto.status !== undefined) data.status = { connect: { code: dto.status } }

    const updated = await this.prisma.order.update({
      where: { id },
      data,
      include: {
        status: true,
        user: {
          select: {
            id: true,
            email: true,
            firstName: true,
            lastName: true,
            username: true,
          },
        },
        items: true,
      },
    })
    return { ...updated, status: updated.status.code }
  }

  async delete(id: number) {
    await this.getById(id)
    await this.prisma.order.delete({ where: { id } })
    return { id, deleted: true }
  }
}
