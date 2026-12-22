import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common'
import * as bcrypt from 'bcrypt'
import { PrismaService } from '../prisma/prisma.service'
import type { AuthUser } from '../common/interfaces/auth-user.interface'
import type { CreateUserDto } from './dto/create-user.dto'
import type { UpdateUserDto } from './dto/update-user.dto'

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const rows = await this.prisma.user.findMany({
      orderBy: { id: 'desc' },
      select: this.publicUserFields(),
    })
    return rows.map(u => ({ ...u, role: u.role.code }))
  }

  async getById(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      select: this.publicUserFields(),
    })
    if (!user) {
      throw new NotFoundException(`Пользователь #${id} не найден`)
    }
    return { ...user, role: user.role.code }
  }

  async create(dto: CreateUserDto) {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    })
    if (existing) {
      throw new BadRequestException('Пользователь с таким email уже существует')
    }

    const passwordHash = await bcrypt.hash(dto.password, 10)
    const user = await this.prisma.user.create({
      data: {
        email: dto.email.toLowerCase(),
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        middleName: dto.middleName,
        username: dto.username,
        group: dto.group,
        faculty: dto.faculty,
        role: { connect: { code: dto.role ?? 'USER' } },
      },
      select: this.publicUserFields(),
    })
    return { ...user, role: user.role.code }
  }

  async update(id: string, dto: UpdateUserDto) {
    await this.getById(id)

    if (dto.email !== undefined) {
      const clash = await this.prisma.user.findUnique({
        where: { email: dto.email.toLowerCase() },
      })
      if (clash && clash.id !== id) {
        throw new BadRequestException('Email уже используется')
      }
    }

    const data: Record<string, unknown> = {}
    if (dto.firstName !== undefined) data.firstName = dto.firstName
    if (dto.lastName !== undefined) data.lastName = dto.lastName
    if (dto.middleName !== undefined) data.middleName = dto.middleName
    if (dto.username !== undefined) data.username = dto.username
    if (dto.email !== undefined) data.email = dto.email.toLowerCase()
    if (dto.group !== undefined) data.group = dto.group
    if (dto.faculty !== undefined) data.faculty = dto.faculty
    if (dto.role !== undefined) data.role = { connect: { code: dto.role } }
    if (dto.totalPoints !== undefined) data.totalPoints = dto.totalPoints

    const updated = await this.prisma.user.update({
      where: { id },
      data,
      select: this.publicUserFields(),
    })
    return { ...updated, role: updated.role.code }
  }

  async delete(id: string) {
    await this.getById(id)
    await this.prisma.user.delete({ where: { id } })
    return { id, deleted: true }
  }

  async adjustPoints(userId: string, delta: number, reason: string, admin: AuthUser) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } })
    if (!user) {
      throw new NotFoundException(`Пользователь #${userId} не найден`)
    }

    const newTotal = Math.max(0, user.totalPoints + delta)

    const [updated] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { totalPoints: newTotal },
        select: this.publicUserFields(),
      }),
      this.prisma.pointsHistory.create({
        data: {
          userId,
          points: delta,
          reason: `[admin#${admin.id}] ${reason}`,
        },
      }),
    ])

    return {
      userId,
      delta,
      reason,
      totalPoints: updated.totalPoints,
    }
  }

  private publicUserFields() {
    return {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      middleName: true,
      username: true,
      role: true,
      group: true,
      faculty: true,
      totalPoints: true,
      tpuId: true,
      createdAt: true,
      updatedAt: true,
    } as const
  }
}
