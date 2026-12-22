import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infrastructure/persistence/prisma/prisma.service";
import {
  TeamResponseDto,
  TeamMemberResponseDto,
} from "./dto/team-response.dto";
import { UpdateTeamDto } from "./dto/update-team.dto";
import type { AuthUser } from "../../common/interfaces/auth-user.interface";

/**
 * TeamsService — бизнес-логика команд.
 * Функция: регистрация команды с капитаном + одобрение заявок.
 *
 * ПОСЛЕ ЭТАПА 4 (миграция 20261212110000 + К3-коррекция 20261213120000):
 *   • TeamMember.eventId — ОБЯЗАТЕЛЬНО (К2: «одна команда на событие»
 *     держится частичным уникальным индексом (eventId, userId) по
 *     активным заявкам/членствам);
 *   • составного ключа (teamId, userId) больше НЕТ — активная строка в
 *     команде ищется findFirst по статусу (rejected/left = история,
 *     повторная заявка — НОВАЯ строка, D6);
 *   • решение капитана фиксируется: decidedAt + decidedById (§3.4);
 *   • выход участника — статус left (строка = история), НЕ удаление;
 *   • регистрация на событие: upsert по (userId,eventId) больше не
 *     существует — ищем АКТИВНУЮ строку (registered|attended), нет —
 *     создаём новую (К1: отменённая строка не мешает);
 *   • отмена регистраций при роспуске команды/выходе — UPDATE
 *     status='cancelled' + cancelledAt + cancelReason (история, D6),
 *     а НЕ удаление;
 *   • К3 ИСПРАВЛЕН: капитанов на событии — СТОЛЬКО, СКОЛЬКО КОМАНД;
 *     «один капитан на команду» держит Team.captainId (скалярный FK).
 *
 * B-012: идентификаторы пользователей — UUID (строки).
 * 3НФ: капитанство команды хранится ОДИН раз — в Team.captainId.
 *
 * PATCH /teams/:id («Управление командой», §4 ТЗ) — только капитан:
 *   • { name } — переименование (уникальность (eventId, name) → 409);
 *   • { isOpen } — открыть/закрыть набор (join при закрытом → 400);
 *   • { captainId } — передача капитанства (одобренному участнику),
 *     флаги EventRegistration.isCaptain перекладываются в той же транзакции.
 */
function userName(u: {
  firstName?: string;
  lastName?: string;
  username?: string;
}): string {
  const parts = [u?.lastName, u?.firstName].filter(Boolean);
  return parts.length ? parts.join(" ") : u?.username || "Пользователь";
}

const ACTIVE_MEMBER = ["pending", "approved"] as const;
const ACTIVE_REG = ["registered", "attended"] as const;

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
    // Багфикс «после выхода из команды нельзя вернуться»: rejected/left —
    // ИСТОРИЯ (строки остаются в БД), но клиенту они не нужны. Раньше
    // myMembership цеплял и историческую строку: после выхода из команды
    // фронт показывал «Заявка отклонена» и прятал кнопку «Вступить»,
    // хотя повторная заявка бэкендом разрешена (новая строка, D6).
    // Теперь наружу уходят ТОЛЬКО активные строки (pending/approved) —
    // myMembership=null после выхода/отклонения, кнопка «Вступить»
    // возвращается, резкая смена команд дважды работает.
    const members: TeamMemberResponseDto[] = (team.members || [])
      .filter((m: any) => ACTIVE_MEMBER.includes(m.status))
      .map((m: any) => ({
        id: m.id,
        userId: m.userId,
        userName: userName(m.user),
        status: m.status as TeamMemberResponseDto["status"],
        isCaptain: m.userId === team.captainId,
        joinedAt: m.joinedAt.toISOString(),
        decidedAt: m.decidedAt ? m.decidedAt.toISOString() : null,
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
      // Тумблер набора (§4 ТЗ): старые ответы без поля читаются фронтами
      // как «открыт» (team.isOpen !== false), поэтому undefined → true.
      isOpen: team.isOpen !== false,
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
    // К2: активные членства — по (eventId, userId); left/rejected не мешают
    // вступлению в другую команду того же события (и не показываются —
    // это история, D6).
    const memberships = await this.prisma.teamMember.findMany({
      where: {
        userId: currentUser.id,
        status: { in: [...ACTIVE_MEMBER] },
      },
      select: { teamId: true },
    });
    const teamIds = memberships.map((m) => m.teamId);
    const teams = await this.prisma.team.findMany({
      where: {
        OR: [
          { captainId: currentUser.id },
          ...(teamIds.length > 0 ? [{ id: { in: teamIds } }] : []),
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
    // по Team.captainId. К3 ИСПРАВЛЕН: у СОБЫТИЯ может быть сколько угодно
    // капитанов (по числу команд) — проверяем только СВОЁ капитанство.
    const existingCaptain = await this.prisma.team.findFirst({
      where: { eventId, captainId: captain.id },
    });
    if (existingCaptain)
      throw new BadRequestException(
        "Вы уже капитан команды на этом мероприятии",
      );

    // К2: капитан не должен быть активным членом другой команды события.
    const activeElsewhere = await this.prisma.teamMember.findFirst({
      where: {
        eventId,
        userId: captain.id,
        status: { in: [...ACTIVE_MEMBER] },
      },
    });
    if (activeElsewhere)
      throw new BadRequestException(
        "Вы уже состоите в другой команде на этом мероприятии",
      );

    try {
      const team = await this.prisma.$transaction(async (tx) => {
        const created = await tx.team.create({
          data: {
            eventId,
            name,
            captainId: captain.id,
            // Э4: eventId обязателен в TeamMember; капитан сразу approved,
            // решение зафиксировано (decidedAt/decidedById — сам капитан).
            members: {
              create: {
                eventId,
                userId: captain.id,
                status: "approved",
                decidedAt: new Date(),
                decidedById: captain.id,
              },
            },
          },
        });
        // Э4 (К1): upsert композитного ключа больше невозможен —
        // активная строка есть? обновляем : создаём новую.
        const activeReg = await tx.eventRegistration.findFirst({
          where: {
            userId: captain.id,
            eventId,
            status: { in: [...ACTIVE_REG] },
          },
        });
        if (activeReg) {
          await tx.eventRegistration.update({
            where: { id: activeReg.id },
            data: {
              registrationType: "participant",
              status: "registered",
              isCaptain: true,
            },
          });
        } else {
          await tx.eventRegistration.create({
            data: {
              userId: captain.id,
              eventId,
              registrationType: "participant",
              status: "registered",
              isCaptain: true, // К3 (испр.): капитанов сколько команд — ок
            },
          });
        }
        return created;
      });

      const fresh = await this.prisma.team.findUnique({
        where: { id: team.id },
        include: this.include(),
      });
      return this.toResponse(fresh, captain.id);
    } catch (err) {
      // К2/К1-гонки держат частичные индексы — переводим в 409.
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        throw new ConflictException(
          "Конфликт уникальности: вы уже записаны/состоите на этом событии",
        );
      }
      throw err;
    }
  }

  async joinTeam(teamId: number, user: AuthUser): Promise<TeamResponseDto> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: this.include(),
    });
    if (!team) throw new NotFoundException("Команда не найдена");

    // «Управление командой» (§4 ТЗ): капитан закрыл набор — новых
    // участников не принимаем. Существующие заявки остаются на
    // усмотрение капитана (approve/reject работает и при закрытом наборе).
    if (team.isOpen === false)
      throw new BadRequestException("Набор закрыт капитаном");

    // К2: активная заявка/членство в ЛЮБОЙ команде события — блок.
    const activeMembership = await this.prisma.teamMember.findFirst({
      where: {
        eventId: team.eventId,
        userId: user.id,
        status: { in: [...ACTIVE_MEMBER] },
      },
    });
    if (activeMembership)
      throw new BadRequestException(
        "Вы уже подали заявку или состоите в команде на этом мероприятии",
      );

    // Активная индивидуальная регистрация — конфликт сценария.
    const reg = await this.prisma.eventRegistration.findFirst({
      where: {
        userId: user.id,
        eventId: team.eventId,
        status: { in: [...ACTIVE_REG] },
      },
    });
    if (reg)
      throw new BadRequestException(
        "Вы уже зарегистрированы на это мероприятие индивидуально",
      );

    // Э4 (D6): rejected/left строки — история; заявка — НОВАЯ строка
    // (частичная уникальность (eventId,userId) активных её пропустит).
    await this.prisma.teamMember.create({
      data: {
        teamId,
        eventId: team.eventId, // К2: eventId обязателен
        userId: user.id,
        status: "pending",
      },
    });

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

    // Э4: активная строка заявки (композитного ключа teamId_userId нет).
    const member = await this.prisma.teamMember.findFirst({
      where: {
        teamId,
        userId: targetUserId,
        status: { in: [...ACTIVE_MEMBER] },
      },
      orderBy: { id: "desc" },
    });
    if (!member) throw new NotFoundException("Заявка не найдена");
    if (status === "approved" && member.status === "approved")
      throw new BadRequestException("Участник уже одобрен");

    await this.prisma.$transaction(async (tx) => {
      // Э4 (§3.4): фиксируем решение — кем и когда.
      await tx.teamMember.update({
        where: { id: member.id },
        data: {
          status,
          decidedAt: new Date(),
          decidedById: captain.id,
        },
      });
      if (status === "approved") {
        // Авто-регистрация одобренного на событие (К1: только АКТИВНАЯ
        // строка считается; отменённая — история, создаём новую).
        const activeReg = await tx.eventRegistration.findFirst({
          where: {
            userId: targetUserId,
            eventId: team.eventId,
            status: { in: [...ACTIVE_REG] },
          },
        });
        if (activeReg) {
          await tx.eventRegistration.update({
            where: { id: activeReg.id },
            data: {
              registrationType: "participant",
              status: "registered",
            },
          });
        } else {
          await tx.eventRegistration.create({
            data: {
              userId: targetUserId,
              eventId: team.eventId,
              registrationType: "participant",
              status: "registered",
            },
          });
        }
      }
    });

    const fresh = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: this.include(),
    });
    return this.toResponse(fresh, captain.id);
  }

  /**
   * PATCH /teams/:id — «Управление командой» (§4 ТЗ). Только капитан.
   *
   * Фронт шлёт поля по одному ({ name } | { isOpen } | { captainId }),
   * но допустимо любое сочетание. Пустой патч → 400 «нечего менять».
   *
   * Правила:
   *   • name        — уникально на событии (@@unique(eventId, name)):
   *                   конфликт → 409; P2002-гонка переводится в 409 тоже;
   *   • isOpen      — тумблер набора (join при false → 400);
   *   • captainId   — только одобренный участник ЭТОЙ команды и не сам
   *                   капитан; флаги isCaptain на активных регистрациях
   *                   события перекладываются атомарно с командой.
   */
  async updateTeam(
    teamId: number,
    user: AuthUser,
    dto: UpdateTeamDto,
  ): Promise<TeamResponseDto> {
    const team = await this.prisma.team.findUnique({
      where: { id: teamId },
      select: {
        id: true,
        eventId: true,
        name: true,
        captainId: true,
        isOpen: true,
      },
    });
    if (!team) throw new NotFoundException("Команда не найдена");
    if (team.captainId !== user.id)
      throw new ForbiddenException("Управлять командой может только капитан");

    const data: { name?: string; isOpen?: boolean; captainId?: string } = {};

    if (dto.name != null && dto.name !== team.name) {
      const clash = await this.prisma.team.findFirst({
        where: { eventId: team.eventId, name: dto.name },
        select: { id: true },
      });
      if (clash)
        throw new ConflictException(
          "Команда с таким названием уже есть на мероприятии",
        );
      data.name = dto.name;
    }

    if (dto.isOpen != null) data.isOpen = dto.isOpen;

    let newCaptainId: string | null = null;
    if (dto.captainId != null) {
      if (dto.captainId === user.id)
        throw new BadRequestException(
          "Капитанство уже у вас — выберите другого участника",
        );
      // Активная (approved) строка участника в ЭТОЙ команде.
      const member = await this.prisma.teamMember.findFirst({
        where: { teamId, userId: dto.captainId, status: "approved" },
        orderBy: { id: "desc" },
        select: { id: true },
      });
      if (!member)
        throw new BadRequestException(
          "Передать капитанство можно только одобренному участнику команды",
        );
      newCaptainId = dto.captainId;
      data.captainId = dto.captainId;
    }

    if (Object.keys(data).length === 0)
      throw new BadRequestException(
        "Нечего менять: отправьте name, isOpen или captainId",
      );

    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.team.update({ where: { id: teamId }, data });
        if (newCaptainId) {
          // 3НФ: капитанство — ОДИН источник правды (Team.captainId).
          // Флаги EventRegistration.isCaptain (B-015) — вторичная проекция
          // для афиши «вы капитан команды»: перекладываем зеркально.
          await tx.eventRegistration.updateMany({
            where: {
              userId: team.captainId,
              eventId: team.eventId,
              status: { in: [...ACTIVE_REG] },
            },
            data: { isCaptain: false },
          });
          await tx.eventRegistration.updateMany({
            where: {
              userId: newCaptainId,
              eventId: team.eventId,
              status: { in: [...ACTIVE_REG] },
            },
            data: { isCaptain: true },
          });
        }
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        throw new ConflictException(
          "Команда с таким названием уже есть на мероприятии",
        );
      }
      throw err;
    }

    const fresh = await this.prisma.team.findUnique({
      where: { id: teamId },
      include: this.include(),
    });
    return this.toResponse(fresh, user.id);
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
      // Роспуск команды капитаном: состав сносится каскадом FK,
      // регистрации участников ОТМЕНЯЮТСЯ (история, D6) — не удаляются.
      const memberUserIds = await this.prisma.teamMember.findMany({
        where: { teamId, status: { in: [...ACTIVE_MEMBER] } },
        select: { userId: true },
      });
      await this.prisma.$transaction(async (tx) => {
        await tx.team.delete({ where: { id: teamId } });
        for (const m of memberUserIds) {
          await tx.eventRegistration.updateMany({
            where: {
              userId: m.userId,
              eventId: team.eventId,
              status: { in: [...ACTIVE_REG] },
            },
            data: {
              status: "cancelled",
              cancelledAt: new Date(),
              cancelReason: "Команда расформирована капитаном",
            },
          });
        }
      });
      return { ok: true, deleted: true };
    }

    // Э4 (§3.4): выход участника — статус left (строка = история).
    const member = await this.prisma.teamMember.findFirst({
      where: {
        teamId,
        userId: user.id,
        status: { in: [...ACTIVE_MEMBER] },
      },
      orderBy: { id: "desc" },
    });
    if (!member) throw new NotFoundException("Вы не в этой команде");

    await this.prisma.$transaction(async (tx) => {
      await tx.teamMember.update({
        where: { id: member.id },
        data: { status: "left", decidedAt: new Date(), decidedById: user.id },
      });
      if (member.status === "approved") {
        // Регистрация, созданная одобрением, отменяется (D6: история).
        await tx.eventRegistration.updateMany({
          where: {
            userId: user.id,
            eventId: team.eventId,
            status: { in: [...ACTIVE_REG] },
          },
          data: {
            status: "cancelled",
            cancelledAt: new Date(),
            cancelReason: "Вышел из команды",
          },
        });
      }
    });
    return { ok: true };
  }
}
