import { Test, type TestingModule } from '@nestjs/testing'
import { NotFoundException } from '@nestjs/common'
import { ShopItemsService } from './shop-items.service'
import { PrismaService } from '../prisma/prisma.service'

describe('ShopItemsService', () => {
  let service: ShopItemsService
  let prisma: any

  beforeEach(async () => {
    prisma = {
      shopItem: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    }

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ShopItemsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile()

    service = module.get<ShopItemsService>(ShopItemsService)
  })

  it('list — возвращает товары с count orderItems', async () => {
    prisma.shopItem.findMany.mockResolvedValue([{ id: 1, _count: { orderItems: 3 } }])
    const result = await service.list()
    expect(result[0]._count.orderItems).toBe(3)
  })

  it('getById — 404 если не найден', async () => {
    prisma.shopItem.findUnique.mockResolvedValue(null)
    await expect(service.getById(999)).rejects.toThrow(NotFoundException)
  })

  it('create — создаёт товар', async () => {
    prisma.shopItem.create.mockResolvedValue({ id: 1, name: 'Кепка' })
    const result = await service.create({ name: 'Кепка', price: 100 } as any)
    expect(result.id).toBe(1)
  })

  it('update — обновляет поля', async () => {
    prisma.shopItem.findUnique.mockResolvedValue({ id: 1 })
    prisma.shopItem.update.mockResolvedValue({ id: 1, name: 'Кепка v2' })
    const result = await service.update(1, { name: 'Кепка v2' })
    expect(result.name).toBe('Кепка v2')
  })

  it('delete — удаляет товар', async () => {
    prisma.shopItem.findUnique.mockResolvedValue({ id: 1 })
    prisma.shopItem.delete.mockResolvedValue({})
    const result = await service.delete(1)
    expect(result.deleted).toBe(true)
  })
})
