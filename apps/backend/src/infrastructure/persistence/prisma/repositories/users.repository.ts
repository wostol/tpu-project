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
import type { User, Level } from "@prisma/client";

type UserWithLevel = User & { currentLevel: Level | null };

/**
 * PrismaUsersRepository — реализация UsersRepositoryPort (B-025).
 *
 * Возвращает доменные снапшоты, не Prisma-модели. Поддерживает работу
 * как singleton (свой клиент), так и внутри транзакции UnitOfWork
 * (конструктор принимает PrismaClientOrTx).
 */
@Injectable()
export class PrismaUsersRepository implements UsersRepositoryPort {
  constructor(@Inject(PrismaService) private readonly db: PrismaClientOrTx) {}

  async findById(id: string): Promise<UserSnapshot | null> {
    const user = await this.db.user.findUnique({ where: { id } });
    return user ? this.toSnapshot(user) : null;
  }

  async findProfileById(id: string): Promise<UserProfile | null> {
    const user = await this.db.user.findUnique({ where: { id } });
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
      include: { currentLevel: true },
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
    });
    return user ? this.toSnapshot(user) : null;
  }

  async findByTpuId(tpuId: string): Promise<UserSnapshot | null> {
    const user = await this.db.user.findUnique({ where: { tpuId } });
    return user ? this.toSnapshot(user) : null;
  }

  async create(data: CreateUserData): Promise<UserSnapshot> {
    const user = await this.db.user.create({ data: this.toCreateData(data) });
    return this.toSnapshot(user);
  }

  async createFromSso(data: CreateUserData): Promise<UserSnapshot> {
    return this.create(data);
  }

  async updateFromSso(
    id: string,
    data: SsoProfileUpdate,
  ): Promise<UserSnapshot | null> {
    const user = await this.db.user.update({ where: { id }, data });
    return this.toSnapshot(user);
  }

  async applyPointsChange(
    userId: string,
    change: UserPointsChange,
  ): Promise<void> {
    await this.db.user.update({
      where: { id: userId },
      data: {
        totalPoints: change.totalPoints,
        lifetimePoints: change.lifetimePoints,
        ...(change.physEdBonus != null
          ? { physEdBonus: change.physEdBonus }
          : {}),
        ...(change.currentLevelId !== undefined
          ? { currentLevelId: change.currentLevelId }
          : {}),
      },
    });
  }

  async changeLevel(userId: string, levelId: number | null): Promise<void> {
    await this.db.user.update({
      where: { id: userId },
      data: { currentLevelId: levelId },
    });
  }

  async getPasswordHash(id: string): Promise<string | null> {
    const user = await this.db.user.findUnique({
      where: { id },
      select: { passwordHash: true },
    });
    return user?.passwordHash || null;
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
      role: data.role ?? "USER",
    };
  }

  private toSnapshot(user: User): UserSnapshot {
    return {
      id: user.id,
      email: user.email,
      role: user.role,
      totalPoints: user.totalPoints,
      lifetimePoints: user.lifetimePoints,
      physEdBonus: Number(user.physEdBonus),
      currentLevelId: user.currentLevelId,
    };
  }

  private toProfile(user: User): UserProfile {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      middleName: user.middleName,
      username: user.username,
      role: user.role,
      group: user.group,
      faculty: user.faculty,
      totalPoints: user.totalPoints,
      lifetimePoints: user.lifetimePoints,
      physEdBonus: Number(user.physEdBonus),
      currentLevelId: user.currentLevelId,
    };
  }
}
