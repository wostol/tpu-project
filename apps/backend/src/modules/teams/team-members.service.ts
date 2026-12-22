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
 * TeamMembersService — заявки и членство в командах ПОСЛЕ ЭТАПА 4
 * (миграция 20261212110000_stage4_reentry_policy).
 *
 * Что изменила БД (решения К1–К3, D5/D6):
 *   • TeamMember.eventId — НОВОЕ ОБЯЗАТЕЛЬНОЕ поле (денормализация из
 *     Team ради частичной уникальности «одна команда на событие»).
 *     Старый код, писавший только {teamId, userId}, падает на
 *     Null constraint violation — этот сервис копирует eventId из
 *     команды при создании заявки.
 *   • Статусы: pending | approved | rejected | left (CHECK в БД).
 *     Повторная заявка после rejected/left — НОВАЯ строка, старая
 *     остаётся историей (D6: «отказался → передумал»).
 *   • Частичные уникальности (SQL, Э4): (eventId,userId) и (teamId,userId)
 *     WHERE status IN ('pending','approved') — активное членство в одном
 *     событии/команде одно; конфликт вставки = P2002 → «вы уже в команде».
 *   • Решение капитана: decidedAt + decidedById (кем и когда — факт).
 *   • Выход участника: status='left' (НЕ DELETE) — слот освобождается,
 *     автосозданная регистрация на событие гасится отменой (К1: UPDATE
 *     status='cancelled', а не удаление строки).
 *
 * Семантика К3 (подтверждена владельцем продукта): пользователь
 * регистрируется на мероприятие один раз; на одном мероприятии он может
 * быть капитаном только ОДНОЙ команды — это держит частичный индекс
 * EventRegistration_captain_uniq (WHERE isCaptain AND активные статусы).
 */

/** Эффективный состав команды (Э2: событие переопределяет дефолт вида спорта). */
function effectiveTeamMax(event: {
  teamMaxSize: number | null;
  sport: { teamMaxSize: number | null } | null;
}): number | null {
  return event.teamMaxSize ?? event.sport?.teamMaxSize ?? null;
}

@Injectable()
export class TeamMembersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Заявка на вступление (пользователь). eventId обязателен (Э4) — копия
   * из Team, неизменяемая. Повторная заявка после rejected/left — новая
   * строка (частичный индекс пропускает неактивные статусы).
   */
  async requestMembership(teamId: number, userId: string) {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: { event: { include: { sport: true } } },
    });
    if (!team) throw new NotFoundException("Команда не найдена");
    if (team.event.allowTeams === false) {
      throw new BadRequestException("Мероприятие проходит без команд");
    }
    // Клочество заявок: очередь не больше лимита команд не проверяем тут —
    // решает капитан (approve) с проверкой состава ниже.

    try {
      const member = await this.prisma.teamMember.create({
        data: {
          teamId: team.id,
          // Э4: копия события из команды — ОБЯЗАТЕЛЬНОЕ поле.
          eventId: team.eventId,
          userId,
          status: "pending",
        },
      });
      return member;
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        // (eventId,userId) среди активных — заявка/членство уже есть.
        throw new ConflictException(
          "Вы уже подали заявку или состоите в команде этого мероприятия",
        );
      }
      throw err;
    }
  }

  /**
   * Одобрение заявки (капитан/админ). Атомарно: статус + решение +
   * авто-регистрация на событие (участник). Проверяет эффективный
   * максимум состава.
   */
  async approveMembership(
    teamId: number,
    memberId: number,
    decidedById: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const member = await tx.teamMember.findUnique({
        where: { id: memberId },
        include: {
          team: { include: { event: { include: { sport: true } } } },
        },
      });
      if (!member || member.teamId !== teamId) {
        throw new NotFoundException("Заявка не найдена");
      }
      if (member.status !== "pending") {
        throw new BadRequestException(
          `Заявка уже обработана (статус: ${member.status})`,
        );
      }

      const event = member.team.event;
      const maxSize = effectiveTeamMax(event);
      if (maxSize != null) {
        const approvedCount = await tx.teamMember.count({
          where: { teamId, status: "approved" },
        });
        if (approvedCount >= maxSize) {
          // Состав считаем БЕЗ капитана-создателя? Нет: капитан тоже член —
          // считаем всех approved. Лимит события/вида спорта — верхняя граница.
          throw new ConflictException(
            `Состав команды полон (максимум ${maxSize} участников)`,
          );
        }
      }

      const updated = await tx.teamMember.update({
        where: { id: memberId },
        data: {
          status: "approved",
          decidedAt: new Date(),
          decidedById,
        },
      });

      // Авто-регистрация на событие (участник). Повторный вход (D6):
      // активной строки нет — создаём новую; уже есть — не трогаем.
      await this.ensureRegistration(tx, member.eventId, member.userId);

      return updated;
    });
  }

  /** Отклонение заявки (капитан/админ): rejected + decidedBy — история. */
  async rejectMembership(
    teamId: number,
    memberId: number,
    decidedById: string,
  ) {
    const member = await this.prisma.teamMember.findUnique({
      where: { id: memberId },
    });
    if (!member || member.teamId !== teamId) {
      throw new NotFoundException("Заявка не найдена");
    }
    if (member.status !== "pending") {
      throw new BadRequestException(
        `Заявка уже обработана (статус: ${member.status})`,
      );
    }
    return this.prisma.teamMember.update({
      where: { id: memberId },
      data: { status: "rejected", decidedAt: new Date(), decidedById },
    });
  }

  /**
   * Выход из команды (участник): status='left', слот освобождается, строка
   * остаётся историей. Автосозданная регистрация на событие гасится
   * ОТМЕНОЙ (К1: UPDATE до cancelled, не DELETE), если она ещё активна и
   * не «прошедшая» (посещение — факт, его не отменяем).
   */
  async leaveTeam(teamId: number, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const member = await tx.teamMember.findFirst({
        where: { teamId, userId, status: { in: ["pending", "approved"] } },
      });
      if (!member) {
        throw new NotFoundException("Вы не состоите в этой команде");
      }

      const updated = await tx.teamMember.update({
        where: { id: member.id },
        data: { status: "left" },
      });

      // Гасим автосозданную регистрацию (К1 + Э4: отмена = UPDATE).
      await tx.eventRegistration.updateMany({
        where: {
          eventId: member.eventId,
          userId,
          status: "registered", // 'attended' — свершившийся факт, не трогаем
        },
        data: {
          status: "cancelled",
          cancelledAt: new Date(),
          cancelReason: "Выход из команды",
        },
      });

      return updated;
    });
  }

  /** Мои заявки/членства (по всем событиям). */
  getMyMemberships(userId: string) {
    return this.prisma.teamMember.findMany({
      where: { userId },
      include: {
        team: { select: { id: true, name: true, eventId: true } },
        event: { select: { id: true, title: true, startDate: true } },
      },
      orderBy: { joinedAt: "desc" },
    });
  }

  /**
   * Авто-регистрация участника на событие (вызывается при approve).
   * Гонку за последний слот решает транзакция + повторное чтение;
   * инвариант «активная пара одна» в любом случае держит частичный индекс.
   */
  private async ensureRegistration(
    tx: Prisma.TransactionClient,
    eventId: number,
    userId: string,
  ) {
    const existing = await tx.eventRegistration.findFirst({
      where: { eventId, userId, status: { in: ["registered", "attended"] } },
    });
    if (existing) return existing;
    try {
      return await tx.eventRegistration.create({
        data: {
          eventId,
          userId,
          registrationType: "participant",
          status: "registered",
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        // Параллельная регистрация победила — считаем, что всё в порядке.
        return null;
      }
      throw err;
    }
  }
}
