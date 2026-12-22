import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'
import type { CreateLevelDto } from './dto/create-level.dto'
import type { UpdateLevelDto } from './dto/update-level.dto'

@Injectable()
export class LevelsService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    return this.prisma.level.findMany({
      orderBy: { minPoints: 'asc' },
    })
  }

  async getById(id: number) {
    const level = await this.prisma.level.findUnique({ where: { id } })
    if (!level) {
      throw new NotFoundException(`Уровень #${id} не найден`)
    }
    return level
  }

  async create(dto: CreateLevelDto) {
    const clash = await this.prisma.level.findFirst({
      where: { minPoints: dto.minPoints },
    })
    if (clash) {
      throw new BadRequestException(
        `Уровень с minPoints=${dto.minPoints} уже существует (id=${clash.id})`,
      )
    }
    return this.prisma.level.create({
      data: {
        code: crypto.randomUUID(),
        name: dto.name,
        minPoints: dto.minPoints,
        description: dto.description,
        bonusPercent: dto.bonusPercent ?? 0,
        prize: dto.prize,
        color: dto.color ?? '#000000',
      },
    })
  }

  async update(id: number, dto: UpdateLevelDto) {
    await this.getById(id)

    if (dto.minPoints !== undefined) {
      const clash = await this.prisma.level.findFirst({
        where: { minPoints: dto.minPoints },
      })
      if (clash && clash.id !== id) {
        throw new BadRequestException(
          `Уровень с minPoints=${dto.minPoints} уже существует (id=${clash.id})`,
        )
      }
    }

    const data: Record<string, unknown> = {}
    if (dto.name !== undefined) data.name = dto.name
    if (dto.minPoints !== undefined) data.minPoints = dto.minPoints
    if (dto.description !== undefined) data.description = dto.description
    if (dto.bonusPercent !== undefined) data.bonusPercent = dto.bonusPercent
    if (dto.prize !== undefined) data.prize = dto.prize
    if (dto.color !== undefined) data.color = dto.color

    return this.prisma.level.update({ where: { id }, data })
  }

  async delete(id: number) {
    await this.getById(id)
    await this.prisma.level.delete({ where: { id } })
    return { id, deleted: true }
  }
}