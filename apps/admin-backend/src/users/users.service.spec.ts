import { Test, type TestingModule } from '@nestjs/testing'
import { BadRequestException, NotFoundException } from '@nestjs/common'
import * as bcrypt from 'bcrypt'
import { UsersService } from './users.service'
import { PrismaService } from '../prisma/prisma.service'

describe('UsersService', () => {
  let service: UsersService
  let prisma: any

  beforeEach(async () => {
    prisma = {
      user: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      pointsHistory: { create: jest.fn() },
      $transaction: jest.fn((arr) => Promise.all(arr)),
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile()

    service = module.get<UsersService>(UsersService)
  })

  describe('list', () => {
    it('возвращает список пользователей', async () => {
      prisma.user.findMany.mockResolvedValue([{ id: '1', role: { code: 'USER' } }])
      const result = await service.list()
      expect(result).toEqual([{ id: '1', role: 'USER' }])
    })
  })

  describe('getById', () => {
    it('бросает 404 если не найден', async () => {
      prisma.user.findUnique.mockResolvedValue(null)
      await expect(service.getById('999')).rejects.toThrow(NotFoundException)
    })
  })

  describe('create', () => {
    it('хеширует пароль через bcrypt', async () => {
      prisma.user.findUnique.mockResolvedValue(null)
      prisma.user.create.mockImplementation(({ data }: { data: any }) =>
        Promise.resolve({ id: '1', ...data, passwordHash: 'hash' }),
      )

      const result = await service.create({
        email: 'new@tpu.ru',
        password: 'pass123',
        firstName: 'A', lastName: 'B',
      } as any)

      expect(result.email).toBe('new@tpu.ru')
      expect(prisma.user.create).toHaveBeenCalled()
      const createCall = prisma.user.create.mock.calls[0][0]
      expect(createCall.data.passwordHash).not.toBe('pass123')
    })

    it('бросает 400 при дубликате email', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: '1' })
      await expect(
        service.create(
          { email: 'dup@tpu.ru', password: 'p', firstName: 'A', lastName: 'B' } as any,
        ),
      ).rejects.toThrow(BadRequestException)
    })
  })

  describe('update', () => {
    it('обновляет роль ADMIN→USER (Вариант A: «Снять админа»)', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: '5',
        email: 'admin@tpu.ru',
        role: { code: 'ADMIN' },
      })
      prisma.user.update.mockImplementation(({ data }: { data: any }) =>
        Promise.resolve({ id: '5', email: 'admin@tpu.ru', role: data.role.connect }),
      )

      const result = await service.update('5', { role: 'USER' })

      expect(result.role).toBe('USER')
      expect(prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: '5' },
          data: expect.objectContaining({ role: { connect: { code: 'USER' } } }),
        }),
      )
    })

    it('обновляет роль USER→ADMIN (назначить админом)', async () => {
      prisma.user.findUnique.mockResolvedValue({
        id: '6',
        email: 'user@tpu.ru',
        role: { code: 'USER' },
      })
      prisma.user.update.mockImplementation(({ data }: { data: any }) =>
        Promise.resolve({ id: '6', email: 'user@tpu.ru', role: data.role.connect }),
      )

      const result = await service.update('6', { role: 'ADMIN' })
      expect(result.role).toBe('ADMIN')
    })
  })

  describe('adjustPoints', () => {
    it('начисляет баллы и пишет в PointsHistory', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: '1', totalPoints: 100 })
      const updatedUser = { id: '1', totalPoints: 150 }
      prisma.user.update.mockResolvedValue(updatedUser)
      prisma.pointsHistory.create.mockResolvedValue({})

      const result = await service.adjustPoints(
        '1',
        50,
        'Участие в мероприятии',
        { id: '99' } as any,
      )

      expect(result.totalPoints).toBe(150)
      expect(prisma.pointsHistory.create).toHaveBeenCalledWith({
        data: { userId: '1', points: 50, reason: '[admin#99] Участие в мероприятии' },
      })
    })

    it('не уходит в минус при списании', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: '1', totalPoints: 30 })
      prisma.user.update.mockResolvedValue({ id: '1', totalPoints: 0 })

      const result = await service.adjustPoints('1', -100, 'Списание', { id: '1' } as any)
      expect(result.totalPoints).toBe(0)
    })
  })
})