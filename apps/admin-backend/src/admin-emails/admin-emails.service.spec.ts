import { Test, type TestingModule } from '@nestjs/testing'
import { BadRequestException, NotFoundException } from '@nestjs/common'
import { AdminEmailsService } from './admin-emails.service'
import { PrismaService } from '../prisma/prisma.service'

describe('AdminEmailsService', () => {
  let service: AdminEmailsService
  let prisma: {
    adminEmail: {
      findMany: jest.Mock
      findUnique: jest.Mock
      create: jest.Mock
      delete: jest.Mock
    }
  }

  beforeEach(async () => {
    prisma = {
      adminEmail: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
      },
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AdminEmailsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile()

    service = module.get<AdminEmailsService>(AdminEmailsService)
  })

  describe('list', () => {
    it('возвращает список email, отсортированный по createdAt desc', async () => {
      const mockList = [
        { id: 2, email: 'b@tpu.ru', createdBy: 1, createdAt: new Date() },
        { id: 1, email: 'a@tpu.ru', createdBy: 1, createdAt: new Date() },
      ]
      prisma.adminEmail.findMany.mockResolvedValue(mockList)

      const result = await service.list()

      expect(result).toEqual(mockList)
      expect(prisma.adminEmail.findMany).toHaveBeenCalledWith({
        orderBy: { createdAt: 'desc' },
      })
    })
  })

  describe('add', () => {
    it('добавляет новый email (нормализация toLowerCase+trim)', async () => {
      prisma.adminEmail.findUnique.mockResolvedValue(null)
      const created = { id: 1, email: 'new@tpu.ru', createdBy: '5', createdAt: new Date() }
      prisma.adminEmail.create.mockResolvedValue(created)

      const result = await service.add('  NEW@tpu.ru  ', '5')

      expect(result).toEqual(created)
      expect(prisma.adminEmail.findUnique).toHaveBeenCalledWith({
        where: { email: 'new@tpu.ru' },
      })
      expect(prisma.adminEmail.create).toHaveBeenCalledWith({
        data: { email: 'new@tpu.ru', createdBy: '5' },
      })
    })

    it('бросает BadRequest при дубликате', async () => {
      prisma.adminEmail.findUnique.mockResolvedValue({ id: 1, email: 'dup@tpu.ru' })

      await expect(service.add('dup@tpu.ru', '5')).rejects.toThrow(BadRequestException)
    })
  })

  describe('remove', () => {
    it('удаляет существующий email', async () => {
      prisma.adminEmail.findUnique.mockResolvedValue({ id: 1, email: 'x@tpu.ru' })
      prisma.adminEmail.delete.mockResolvedValue(undefined)

      const result = await service.remove('  X@tpu.ru  ')

      expect(result).toEqual({ email: 'x@tpu.ru', deleted: true })
      expect(prisma.adminEmail.delete).toHaveBeenCalledWith({
        where: { email: 'x@tpu.ru' },
      })
    })

    it('бросает NotFound при удалении несуществующего', async () => {
      prisma.adminEmail.findUnique.mockResolvedValue(null)

      await expect(service.remove('nope@tpu.ru')).rejects.toThrow(NotFoundException)
    })
  })

  describe('isWhitelisted', () => {
    it('true если email есть в таблице', async () => {
      prisma.adminEmail.findUnique.mockResolvedValue({ id: 1 })

      const result = await service.isWhitelisted('Admin@TPU.ru')

      expect(result).toBe(true)
      expect(prisma.adminEmail.findUnique).toHaveBeenCalledWith({
        where: { email: 'admin@tpu.ru' },
        select: { id: true },
      })
    })

    it('false если email отсутствует', async () => {
      prisma.adminEmail.findUnique.mockResolvedValue(null)
      expect(await service.isWhitelisted('nope@tpu.ru')).toBe(false)
    })
  })
})
