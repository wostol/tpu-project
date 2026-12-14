import { Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import type { UpdateOrderDto } from './dto/update-order.dto'

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    return this.prisma.order.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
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
  }

  async getById(id: number) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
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
    return order
  }

  async update(id: number, dto: UpdateOrderDto) {
    await this.getById(id)

    const data: Record<string, unknown> = {}
    if (dto.status !== undefined) data.status = dto.status

    return this.prisma.order.update({
      where: { id },
      data,
      include: {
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
  }

  async delete(id: number) {
    await this.getById(id)
    await this.prisma.order.delete({ where: { id } })
    return { id, deleted: true }
  }
}
