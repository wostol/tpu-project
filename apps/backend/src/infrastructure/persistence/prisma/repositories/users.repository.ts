import { Inject, Injectable } from "@nestjs/common";
import { PrismaService, type PrismaClientOrTx } from "../prisma.service";
import type {
  UsersRepositoryPort,
  UserPointsChange,
  CreateUserData,
  SsoProfileUpdate,
  UserProfile,
} from "../../../../application/ports/repositories/users.repository.port";
import type { UserSnapshot } from "../../../../domain/user/user.aggregate";
import { ValidationDomainError } from "../../../../domain/shared/domain-error";
import type { User, Level, Role } from "@prisma/client";

type UserWithRole = User & { role: Role };
type UserWithLevel = User & { currentLevel: Level | null; role: Role };

/**
 * PrismaUsersRepository — реализация UsersRepositoryPort (B-025).
 *
 * Возвращает доменные снапшоты, не Prisma-модели. Поддерживает работу
 * как singleton (свой клиент), так и внутри транзакции UnitOfWork
 * (конструктор принимает PrismaClientOrTx).
 *
 * 3НФ: User.roleId — FK на справочник Role. Домен/приложение продолжают
 * работать с КОДОМ роли (UserSnapshot.role = "USER" | "ADMIN" | "PF"):
 * репозиторий резолвит код ↔ id на границе persistence. JWT, RolesGuard
 * и API-контракты не изменились.
 */
@Injectable()
export class PrismaUsersRepository implements UsersRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  async findById(id: string): Promise<UserSnapshot | null> {
    const user = await this.db.user.findUnique({
      where: { id },
      include: { role: true },
    });
    return user ? this.toSnapshot(user) : null;
  }

  async findProfileById(id: string): Promise<UserProfile | null> {
    const user = await this.db.user.findUnique({
      where: { id },
      include: { role: true },
    });
    return user ? this.toProfile(user) : null;
  }

  async findByIdWithLevel(
    id: string,
  ): Promise<
    | (UserSnapshot & { levelCode: string | null; levelBonusPercent: number })
    | null
  > {
    const user = (await this.db.user.findUnique({
      where: { id },
      include: { currentLevel: true, role: true },
    })) as UserWithLevel | null;
    if (!user) return null;
    return {
      ...this.toSnapshot(user),
      levelCode: user.currentLevel?.code ?? null,
      levelBonusPercent: user.currentLevel?.bonusPercent ?? 0,
    };
  }

  async findByEmail(email: string): Promise<UserSnapshot | null> {
    const user = await this.db.user.findUnique({
      where: { email: email.toLowerCase() },
      include: { role: true },
    });
    return user ? this.toSnapshot(user) : null;
  }

  async findByTpuId(tpuId: string): Promise<UserSnapshot | null> {
    const user = await this.db.user.findUnique({
      where: { tpuId },
      include: { role: true },
    });
    return user ? this.toSnapshot(user) : null;
  }

  async create(data: CreateUserData): Promise<UserSnapshot> {
    const roleId = await this.resolveRoleId(data.role ?? "USER");
    const user = await this.db.user.create({
      data: { ...this.toCreateData(data), roleId },
      include: { role: true },
    });
    return this.toSnapshot(user);
  }

  async createFromSso(data: CreateUserData): Promise<UserSnapshot> {
    return this.create(data);
  }

  async updateFromSso(
    id: string,
    data: SsoProfileUpdate,
  ): Promise<UserSnapshot | null> {
    const user = await this.db.user.update({
      where: { id },
      data,
      include: { role: true },
    });
    return user ? this.toSnapshot(user) : null;
  }

  /**
   * Аудит, дефект К1 (критический): применение дельты балансов.
   *
   * Списание (totalPointsDelta < 0) — АТОМАРНЫЙ УСЛОВНЫЙ ДЕКРЕМЕНТ:
   * UPDATE ... WHERE totalPoints >= |дельта|. Два параллельных checkout
   * одного пользователя больше не могут списать баллы дважды — первый
   * декрементит баланс, второй не проходит guard (0 строк) → доменная
   * ошибка → транзакция откатывается целиком (вместе с заказом).
   *
   * Начисление/возврат (totalPointsDelta > 0) — инкременты: параллельные
   * начисления (отметки разных событий) не затирают друг друга.
   *
   * Дополнительная страховка — CHECK user_points_nonnegative_chk (миграция
   * 20261220100500): баланс в минус не уйдёт даже при обходе guard.
   */
  async applyPointsChange(
    userId: string,
    change: UserPointsChange,
  ): Promise<void> {
    if (change.totalPointsDelta < 0) {
      const result = await this.db.user.updateMany({
        where: { id: userId, totalPoints: { gte: -change.totalPointsDelta } },
        data: {
          totalPoints: { decrement: -change.totalPointsDelta },
          ...(change.lifetimePointsDelta > 0
            ? { lifetimePoints: { increment: change.lifetimePointsDelta } }
            : {}),
          ...(change.physEdBonusDelta
            ? { physEdBonus: { increment: change.physEdBonusDelta } }
            : {}),
          ...(change.currentLevelId !== undefined
            ? { currentLevelId: change.currentLevelId }
            : {}),
        },
      });
      if (result.count === 0) {
        // Guard не прошёл: баланс изменился параллельно (гонка) — отказ.
        throw new ValidationDomainError(
          "Недостаточно баллов для операции — баланс изменился, попробуйте ещё раз",
        );
      }
      return;
    }

    const hasChanges =
      change.totalPointsDelta > 0 ||
      change.lifetimePointsDelta > 0 ||
      change.physEdBonusDelta !== undefined ||
      change.currentLevelId !== undefined;
    if (hasChanges) {
      await this.db.user.update({
        where: { id: userId },
        data: {
          ...(change.totalPointsDelta > 0
            ? { totalPoints: { increment: change.totalPointsDelta } }
            : {}),
          ...(change.lifetimePointsDelta > 0
            ? { lifetimePoints: { increment: change.lifetimePointsDelta } }
            : {}),
          ...(change.physEdBonusDelta
            ? { physEdBonus: { increment: change.physEdBonusDelta } }
            : {}),
          ...(change.currentLevelId !== undefined
            ? { currentLevelId: change.currentLevelId }
            : {}),
        },
      });
    }
  }

  /**
   * Р3 (F-133, D10): факт согласия на ПДн. Идемпотентно — первый
   * зафиксированный факт не перезатирается повторными вызовами.
   */
  async recordPdConsent(
    userId: string,
    consent: { version: string; source: string },
  ): Promise<{ at: Date; version: string; source: string }> {
    const existing = await this.db.user.findUnique({
      where: { id: userId },
      select: {
        pdConsentAt: true,
        pdConsentVersion: true,
        pdConsentSource: true,
      },
    });
    if (existing?.pdConsentAt) {
      return {
        at: existing.pdConsentAt,
        version: existing.pdConsentVersion ?? consent.version,
        source: existing.pdConsentSource ?? consent.source,
      };
    }
    const at = new Date();
    await this.db.user.update({
      where: { id: userId },
      data: {
        pdConsentAt: at,
        pdConsentVersion: consent.version,
        pdConsentSource: consent.source,
      },
    });
    return { at, version: consent.version, source: consent.source };
  }

  async changeLevel(
    userId: string,
    levelId: number | null,
    levelBonusPercent?: number | null,
  ): Promise<void> {
    await this.db.user.update({
      where: { id: userId },
      data: {
        currentLevelId: levelId,
        // B-016: снимок личного % бонуса физ-ры с нового уровня.
        ...(levelBonusPercent != null
          ? { physEdBonusPercent: levelBonusPercent }
          : {}),
      },
    });
  }

  async getPasswordHash(id: string): Promise<string | null> {
    const user = await this.db.user.findUnique({
      where: { id },
      select: { passwordHash: true },
    });
    return user?.passwordHash || null;
  }

  /** 3НФ: код роли ("USER") → id справочника Role. Бросает при отсутствии. */
  private async resolveRoleId(code: string): Promise<number> {
    const role = await this.db.role.findUnique({ where: { code } });
    if (!role) {
      throw new Error(
        `Роль «${code}» отсутствует в справочнике Role — выполните prisma:seed`,
      );
    }
    return role.id;
  }

  private toCreateData(data: CreateUserData) {
    return {
      email: data.email.toLowerCase(),
      passwordHash: data.passwordHash,
      firstName: data.firstName,
      lastName: data.lastName,
      middleName: data.middleName ?? null,
      username: data.username ?? null,
      tpuId: data.tpuId ?? null,
      group: data.group ?? null,
      faculty: data.faculty ?? null,
    };
  }

  private toSnapshot(user: UserWithRole): UserSnapshot {
    return {
      id: user.id,
      email: user.email,
      role: user.role.code,
      totalPoints: user.totalPoints,
      lifetimePoints: user.lifetimePoints,
      physEdBonus: Number(user.physEdBonus),
      currentLevelId: user.currentLevelId,
    };
  }

  private toProfile(user: UserWithRole): UserProfile {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      middleName: user.middleName,
      username: user.username,
      role: user.role.code,
      group: user.group,
      faculty: user.faculty,
      totalPoints: user.totalPoints,
      lifetimePoints: user.lifetimePoints,
      physEdBonus: Number(user.physEdBonus),
      physEdBonusPercent: user.physEdBonusPercent,
      currentLevelId: user.currentLevelId,
      createdAt: user.createdAt,
      // Р3 (F-133, D10): факт согласия на ПДн (NULL = плашка на входе).
      pdConsentAt: user.pdConsentAt,
      pdConsentVersion: user.pdConsentVersion,
      pdConsentSource: user.pdConsentSource,
    };
  }
}
