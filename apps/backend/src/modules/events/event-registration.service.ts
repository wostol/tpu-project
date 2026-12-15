import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infrastructure/persistence/prisma/prisma.service";

/**
 * EventRegistrationService — запись на мероприятие ПОСЛЕ ЭТАПА 4
 * (миграция 20261212110000_stage4_reentry_policy, решения К1/К3, D6/D12).
 *
 * Что изменила БД:
 *   • Глобальная уникальность (userId, eventId) СНЯТА — вместо неё частичный
 *     индекс по АКТИВНЫМ строкам (registered | attended). Отменённая
 *     регистрация — ИСТОРИЯ: повторный вход создаёт НОВУЮ строку, старая
 *     остаётся (D6: «отписался → передумал»).
 *   • Отмена — UPDATE {status:'cancelled', cancelledAt, cancelReason},
 *     а НЕ DELETE (старый код, удалявший строку, молча терял историю).
 *   • Домены (SQL-CHECK): registrationType ∈ participant|fan,
 *     status ∈ registered|attended|cancelled — мусорный код не пройдёт.
 *   • К3: один капитан мероприятия — частичный индекс по eventId
 *     WHERE isCaptain AND активные. Назначение второго капитана → P2002.
 *   • Строка регистрации остаётся, если пользователь вышел из команды:
 *     отмену инициирует leaveTeam (см. team-members.service.ts).
 */
@Injectable()
export class EventRegistrationService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Запись на мероприятие (пользователь). Повторная запись после отмены —
   * новая строка (индекс пропускает cancelled). Дедлайн проверяем по
   * registrationDeadline события.
   */
  async register(
    userId: string,
    eventId: number,
    registrationType: "participant" | "fan" = "participant",
  ) {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, registrationDeadline: true, status: true },
    });
    if (!event) throw new NotFoundException("Мероприятие не найдено");
    if (new Date() > event.registrationDeadline) {
      throw new BadRequestException("Запись на мероприятие закрыта");
    }

    try {
      return await this.prisma.eventRegistration.create({
        data: { userId, eventId, registrationType, status: "registered" },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        // Активная пара уже есть (или второй капитан — К3).
        throw new ConflictException("Вы уже записаны на это мероприятие");
      }
      throw err;
    }
  }

  /**
   * Отмена своей регистрации (К1: UPDATE, не DELETE). Отменить можно
   * только «registered» (attended — свершившийся факт с баллами).
   */
  async cancelOwn(userId: string, eventId: number, reason?: string) {
    const row = await this.prisma.eventRegistration.findFirst({
      where: { userId, eventId, status: "registered" },
      orderBy: { id: "desc" },
    });
    if (!row) {
      throw new NotFoundException("Активная регистрация не найдена");
    }
    return this.prisma.eventRegistration.update({
      where: { id: row.id },
      data: {
        status: "cancelled",
        cancelledAt: new Date(),
        cancelReason: reason ?? "Отменено пользователем",
      },
    });
  }

  /** Активные регистрации пользователя (для «моих мероприятий»). */
  getActive(userId: string) {
    return this.prisma.eventRegistration.findMany({
      where: { userId, status: { in: ["registered", "attended"] } },
      include: {
        event: { select: { id: true, title: true, startDate: true } },
      },
      orderBy: { registeredAt: "desc" },
    });
  }

  /**
   * Назначить капитана мероприятия (К3, B-015: капитан — привилегия
   * участника, ОДИН на событие; бонус +30 ставит ScoringService).
   * Частичный индекс EventRegistration_captain_uniq держит инвариант даже
   * при гонке двух админов: второй isCaptain=true → P2002.
   */
  async setEventCaptain(eventId: number, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.eventRegistration.findFirst({
        where: {
          eventId,
          userId,
          status: { in: ["registered", "attended"] },
          registrationType: "participant",
        },
      });
      if (!row) {
        throw new NotFoundException(
          "Пользователь не записан на мероприятие как участник",
        );
      }
      try {
        return await tx.eventRegistration.update({
          where: { id: row.id },
          data: { isCaptain: true },
        });
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002"
        ) {
          throw new ConflictException(
            "У мероприятия уже есть капитан (К3: один капитан на событие)",
          );
        }
        throw err;
      }
    });
  }

  /** Снять капитана (явное действие админа, не побочный эффект). */
  async unsetEventCaptain(eventId: number, userId: string) {
    await this.prisma.eventRegistration.updateMany({
      where: { eventId, userId, isCaptain: true },
      data: { isCaptain: false },
    });
    return { ok: true };
  }
}
