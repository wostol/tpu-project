import { Injectable, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import type { CreateShopItemDto } from './dto/create-shop-item.dto'
import type { UpdateShopItemDto } from './dto/update-shop-item.dto'

@Injectable()
export class ShopItemsService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    return this.prisma.shopItem.findMany({
      orderBy: { id: 'desc' },
      include: { _count: { select: { orderItems: true } } },
    })
  }

  async getById(id: number) {
    const item = await this.prisma.shopItem.findUnique({
      where: { id },
      include: { _count: { select: { orderItems: true } } },
    })
    if (!item) {
      throw new NotFoundException(`Товар #${id} не найден`)
    }
    return item
  }

  async create(dto: CreateShopItemDto) {
    return this.prisma.shopItem.create({
      data: {
        name: dto.name,
        description: dto.description,
        price: dto.price,
        image: dto.image,
        points: dto.points ?? 0,
      },
    })
  }

  async update(id: number, dto: UpdateShopItemDto) {
    await this.getById(id)

    const data: Record<string, unknown> = {}
    if (dto.name !== undefined) data.name = dto.name
    if (dto.description !== undefined) data.description = dto.description
    if (dto.price !== undefined) data.price = dto.price
    if (dto.image !== undefined) data.image = dto.image
    if (dto.points !== undefined) data.points = dto.points

    return this.prisma.shopItem.update({ where: { id }, data })
  }

  async delete(id: number) {
    await this.getById(id)
    await this.prisma.shopItem.delete({ where: { id } })
    return { id, deleted: true }
  }
}
