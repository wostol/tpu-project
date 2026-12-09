import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
} from "@nestjs/common";
import { PrismaService } from "../../infrastructure/persistence/prisma/prisma.service";
import {
  TeamResponseDto,
  TeamMemberResponseDto,
} from "./dto/team-response.dto";
import type { AuthUser } from "../../common/interfaces/auth-user.interface";

/**
 * TeamsService — бизнес-логика команд.
 * Функция: регистрация команды с капитаном + одобрение заявок.
 *
 * B-012: идентификаторы пользователей — UUID (строки).
 *
 * 3НФ: капитанство команды хранится ОДИН раз — в Team.captainId.
 * TeamMember.isCaptain удалён (был выводим); API по-прежнему отдаёт
 * вычисляемое поле isCaptain — контракт фронтенда не изменился.
 *
 * Примечание (B-025): модуль команд использует Prisma напрямую — он не
 * входит в список агрегатов дорожной карты (User/Order/ShopItem/Level/
 * PointsHistory/Notification/Event) и был добавлен позже фазы 1/2;
 * миграция на репозитории — следующий шаг (не блокирует задачи 1–2).
 */
function userName(u: {
  firstName?: string;
  lastName?: string;
  username?: string;
}): string {
  const parts = [u?.lastName, u?.firstName].filter(Boolean);
  return parts.length ? parts.join(" ") : u?.username || "Пользователь";
}

@Injectable()
export class TeamsService {
  constructor(private readonly prisma: PrismaService) {}

  // Возвращает include для Prisma-запросов команд.
  // 3НФ: сортировка по joinedAt — капитан выводится из team.captainId
  // и поднимается в начало списка в toResponse.
  private include() {
    return {
      captain: {
        select: { id: true, firstName: true, lastName: true, username: true },
      },
      members: {
        orderBy: [{ joinedAt: "asc" as const }],
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              username: true,
            },
          },
        },
      },
    };
  }

  private toResponse(team: any, currentUserId: string | null): TeamResponseDto {
    // 3НФ: isCaptain выводим из Team.captainId (в TeamMember поля больше нет).
    const members: TeamMemberResponseDto[] = (team.members || [])
      .map((m: any) => ({
        id: m.id,
        userId: m.userId,
        userName: userName(m.user),
        status: m.status as TeamMemberResponseDto["status"],
        isCaptain: m.userId === team.captainId,
        joinedAt: m.joinedAt.toISOString(),
        joinedAtRaw: m.joinedAt.getTime(),
      }))
      .sort((a: any, b: any) =>
        a.isCaptain === b.isCaptain
          ? a.joinedAtRaw - b.joinedAtRaw
          : a.isCaptain
            ? -1
            : 1,
      )
      .map(({ joinedAtRaw, ...m }: any) => m);
    const mine = currentUserId
      ? members.find((m) => m.userId === currentUserId)
      : undefined;
    return {
      id: team.id,
      eventId: team.eventId,
      name: team.name,
      captainId: team.captainId,
      captainName: userName(team.captain),
      approvedCount: members.filter((m) => m.status === "approved").length,
      pendingCount: members.filter((m) => m.status === "pending").length,
      members,
      myMembership: mine
        ? { status: mine.status, isCaptain: mine.isCaptain }
        : null,
    };
  }

  async listForEvent(
    eventId: number,
    currentUser: AuthUser | null,
  ): Promise<TeamResponseDto[]> {
    const teams = await this.prisma.team.findMany({
      where: { eventId },
      orderBy: { createdAt: "asc" },
      include: this.include(),
    });
    return teams.map((t) => this.toResponse(t, currentUser?.id ?? null));
  }

  async listMy(
    currentUser: AuthUser,
  ): Promise<(TeamResponseDto & { eventTitle: string })[]> {
    const teams = await this.prisma.team.findMany({
      where: {
        OR: [
          { captainId: currentUser.id },
          {
            members: {
              some: { userId: currentUser.id, status: { not: "rejected" } },
            },
          },
        ],
      },
      orderBy: { createdAt: "desc" },
      include: {
        event: { select: { id: true, title: true } },
        ...this.include(),
      },
    });
    return teams.map((t) => ({
      ...this.toResponse(t, currentUser.id),
      eventTitle: t.event.title,
    }));
  }

  async createTeam(
    eventId: number,
    captain: AuthUser,
    name: string,
  ): Promise<TeamResponseDto> {
    const event = await this.prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true },
    });
    if (!event) throw new NotFoundException("Мероприятие не найдено");

    // 3НФ: «уже капитан команды на этом мероприятии» — проверяем напрямую
    // по Team.captainId (раньше — через дублированный флаг TeamMember.isCaptain).
    const existingCaptain = await this.prisma.team.findFirst({
      where: { eventId, captainId: captain.id },
    });
    if (existingCaptain)
      throw new BadRequestException(
        "Вы уже капитан команды на этом мероприятии",
      );

    const team = await this.prisma.$transaction(async (tx) => {
      const created = await tx.team.create({
        data: {
          eventId,
          name,
          captainId: captain.id,
          // 3НФ: капитанство хранит Team.captainId — флага в членстве нет.
          members: {
            create: { userId: captain.id, status: "approved" },
          },
        },
      });
      await tx.eventRegistration.upsert({
        where: { userId_eventId: { userId: captain.id, eventId } },
        update: { registrationType: "participant", status: "registered" },
        create: {
          userId: captain.id,
          eventId,
          registrationType: "participant",
          status: "registered",
          isCaptain: true,
        },
      });
      return created;
    });

    const fresh = await this.prisma.team.findUnique({
      where: { id: team.id },
      include: this.include(),
    });
    return this.toResponse(fresh, captain.id);
  }

  async joinTeam(teamId: number, user: AuthUser): Promise<TeamResponseDto> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: this.include(),
    });
    if (!team) throw new NotFoundException("Команда не найдена");

    const existing = (team as any).members.find(
      (m: any) => m.userId === user.id,
    );
    if (existing) {
      if (existing.status === "rejected") {
        await this.prisma.teamMember.update({
          where: { id: existing.id },
          data: { status: "pending" },
        });
      } else {
        throw new BadRequestException("Вы уже в этой команде");
      }
    } else {
      const reg = await this.prisma.eventRegistration.findUnique({
        where: {
          userId_eventId: { userId: user.id, eventId: team.eventId },
        },
      });
      if (reg)
        throw new BadRequestException(
          "Вы уже зарегистрированы на это мероприятие индивидуально",
        );

      await this.prisma.teamMember.create({
        data: { teamId, userId: user.id, status: "pending" },
      });
    }

    const fresh = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: this.include(),
    });
    return this.toResponse(fresh, user.id);
  }

  async setMemberStatus(
    teamId: number,
    targetUserId: string,
    captain: AuthUser,
    status: "approved" | "rejected",
  ): Promise<TeamResponseDto> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, captainId: true, eventId: true },
    });
    if (!team) throw new NotFoundException("Команда не найдена");
    if (team.captainId !== captain.id)
      throw new ForbiddenException("Управлять заявками может только капитан");

    const member = await this.prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId, userId: targetUserId } },
    });
    if (!member) throw new NotFoundException("Заявка не найдена");
    if (status === "approved" && member.status === "approved")
      throw new BadRequestException("Участник уже одобрен");

    await this.prisma.$transaction(async (tx) => {
      await tx.teamMember.update({
        where: { id: member.id },
        data: { status },
      });
      if (status === "approved") {
        await tx.eventRegistration.upsert({
          where: {
            userId_eventId: { userId: targetUserId, eventId: team.eventId },
          },
          update: { registrationType: "participant", status: "registered" },
          create: {
            userId: targetUserId,
            eventId: team.eventId,
            registrationType: "participant",
            status: "registered",
          },
        });
      }
    });

    const fresh = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: this.include(),
    });
    return this.toResponse(fresh, captain.id);
  }

  async leaveTeam(
    teamId: number,
    user: AuthUser,
  ): Promise<{ ok: true; deleted?: boolean }> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, captainId: true, eventId: true },
    });
    if (!team) throw new NotFoundException("Команда не найдена");

    if (team.captainId === user.id) {
      const memberUserIds = await this.prisma.teamMember.findMany({
        where: { teamId },
        select: { userId: true },
      });
      await this.prisma.$transaction(async (tx) => {
        await tx.team.delete({ where: { id: teamId } });
        for (const m of memberUserIds) {
          await tx.eventRegistration.deleteMany({
            where: { userId: m.userId, eventId: team.eventId },
          });
        }
      });
      return { ok: true, deleted: true };
    }

    const member = await this.prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId, userId: user.id } },
    });
    if (!member) throw new NotFoundException("Вы не в этой команде");

    await this.prisma.$transaction(async (tx) => {
      await tx.teamMember.delete({ where: { id: member.id } });
      if (member.status === "approved") {
        await tx.eventRegistration.deleteMany({
          where: { userId: user.id, eventId: team.eventId },
        });
      }
    });
    return { ok: true };
  }
}
