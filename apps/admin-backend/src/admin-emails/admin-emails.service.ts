import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common'
import { PrismaService } from '../prisma/prisma.service'

/**
 * AdminEmailsService — управление whitelist email-адресов админов.
 *
 * Whitelist — это «пропуск» при входе через TPU OAuth: если email
 * пользователя есть в таблице AdminEmail, ему ставится role=ADMIN.
 *
 * Важно: удаление из whitelist НЕ снимает уже выданную роль ADMIN
 * в таблице User. Для отзыва роли используйте PATCH /api/users/:id
 * { role: 'USER' } (и затем удалите email из whitelist, чтобы при
 * следующем входе пользователь не получил роль снова).
 */
@Injectable()
export class AdminEmailsService {
  private readonly logger = new Logger(AdminEmailsService.name)

  constructor(private readonly prisma: PrismaService) {}

  /** Список всех email в whitelist. */
  async list() {
    return this.prisma.adminEmail.findMany({
      orderBy: { createdAt: 'desc' },
    })
  }

  /** Добавить email в whitelist. createdBy — id админа-инициатора (аудит). */
  async add(email: string, createdBy: number) {
    const normalized = this.normalize(email)

    const existing = await this.prisma.adminEmail.findUnique({
      where: { email: normalized },
    })
    if (existing) {
      throw new BadRequestException(
        `Email ${normalized} уже в списке админов`,
      )
    }

    const record = await this.prisma.adminEmail.create({
      data: { email: normalized, createdBy },
    })
    this.logger.log(`+ AdminEmail added: ${normalized} by admin#${createdBy}`)
    return record
  }

  /** Убрать email из whitelist. */
  async remove(email: string) {
    const normalized = this.normalize(email)
    const existing = await this.prisma.adminEmail.findUnique({
      where: { email: normalized },
    })
    if (!existing) {
      throw new NotFoundException(
        `Email ${normalized} не найден в списке админов`,
      )
    }
    await this.prisma.adminEmail.delete({ where: { email: normalized } })
    this.logger.log(`- AdminEmail removed: ${normalized}`)
    return { email: normalized, deleted: true }
  }

  /**
   * Проверяет, есть ли email в whitelist.
   * Используется в AuthService.tpuLogin как одно из условий выдачи role=ADMIN.
   */
  async isWhitelisted(email: string): Promise<boolean> {
    const normalized = this.normalize(email)
    const found = await this.prisma.adminEmail.findUnique({
      where: { email: normalized },
      select: { id: true },
    })
    return !!found
  }

  private normalize(email: string): string {
    return email.toLowerCase().trim()
  }
}
