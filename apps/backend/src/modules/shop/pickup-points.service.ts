import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/persistence/prisma/prisma.service";

/**
 * PickupPointsService — query-сервис точек выдачи (Э5, D17).
 *
 * Выбор точки обязателен при оформлении заказа (фронт показывает список
 * активных точек ДО подтверждения); заказ хранит снапшот адреса.
 * B-025: тонкий справочник без доменных инвариантов — читаем Prisma
 * напрямую (как ShopAdminController делает для категорий).
 */
@Injectable()
export class PickupPointsService {
  constructor(private readonly prisma: PrismaService) {}

  async listActive() {
    return this.prisma.pickupPoint.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        address: true,
        hours: true,
        contact: true,
        responsible: true,
      },
    });
  }
}
