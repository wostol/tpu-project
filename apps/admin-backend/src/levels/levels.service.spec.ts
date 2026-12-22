import { Test, type TestingModule } from '@nestjs/testing'
import { BadRequestException, NotFoundException } from '@nestjs/common'
import { LevelsService } from './levels.service'
import { PrismaService } from '../prisma/prisma.service'

describe('LevelsService', () => {
  let service: LevelsService
  let prisma: any

  beforeEach(async () => {
    prisma = {
      level: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LevelsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile()

    service = module.get<LevelsService>(LevelsService)
  })

  it('list — сортировка по minPoints asc', async () => {
    prisma.level.findMany.mockResolvedValue([{ id: 1, minPoints: 0 }])
    const result = await service.list()
    expect(prisma.level.findMany).toHaveBeenCalledWith({ orderBy: { minPoints: 'asc' } })
    expect(result).toHaveLength(1)
  })

  it('getById — 404 если не найден', async () => {
    prisma.level.findUnique.mockResolvedValue(null)
    await expect(service.getById(999)).rejects.toThrow(NotFoundException)
  })

  it('create — 400 при дубликате minPoints', async () => {
    prisma.level.findFirst.mockResolvedValue({ id: 1, minPoints: 500 })
    await expect(service.create({ name: 'L', minPoints: 500 } as any)).rejects.toThrow(BadRequestException)
  })

  it('create — создаёт уровень с дефолтами', async () => {
    prisma.level.findFirst.mockResolvedValue(null)
    prisma.level.create.mockResolvedValue({ id: 1 })
    await service.create({ name: 'L', minPoints: 100 } as any)
    expect(prisma.level.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: 'L', minPoints: 100, bonusPercent: 0, color: '#000000',
      }),
    })
  })

  it('update — обновляет поля', async () => {
    prisma.level.findUnique.mockResolvedValue({ id: 1 })
    prisma.level.findFirst.mockResolvedValue(null)
    prisma.level.update.mockResolvedValue({ id: 1, name: 'New' })
    const result = await service.update(1, { name: 'New' })
    expect(result.name).toBe('New')
  })

  it('delete — удаляет уровень', async () => {
    prisma.level.findUnique.mockResolvedValue({ id: 1 })
    prisma.level.delete.mockResolvedValue({})
    const result = await service.delete(1)
    expect(result.deleted).toBe(true)
  })
})
