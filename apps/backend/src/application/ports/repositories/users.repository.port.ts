import type { UserSnapshot } from "../../../domain/user/user.aggregate";

/**
 * Полный профиль для /profile/me (query). Снапшот UserAggregate — только
 * балансовые поля; профиль — display-поля. Разделение: командам нужен
 * агрегат, запросам — полная карточка (CQS-lite).
 */
export interface UserProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  middleName: string | null;
  username: string | null;
  role: string;
  group: string | null;
  faculty: string | null;
  totalPoints: number;
  lifetimePoints: number;
  physEdBonus: number;
  currentLevelId: number | null;
}

/**
 * UsersRepositoryPort — порт репозитория пользователей (B-025).
 *
 * Контракт: возвращает доменные сущности/снапшоты, не Prisma-модели.
 */
export interface UserPointsChange {
  totalPoints: number;
  lifetimePoints: number;
  physEdBonus?: number;
  currentLevelId?: number | null;
}

export interface CreateUserData {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  username?: string | null;
  tpuId?: string | null;
  group?: string | null;
  faculty?: string | null;
  role?: string;
}

export interface SsoProfileUpdate {
  tpuId?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  middleName?: string | null;
  group?: string | null;
  faculty?: string | null;
}

export interface UsersRepositoryPort {
  findById(id: string): Promise<UserSnapshot | null>;
  findProfileById(id: string): Promise<UserProfile | null>;
  findByIdWithLevel(
    id: string,
  ): Promise<
    | (UserSnapshot & { levelCode: string | null; levelBonusPercent: number })
    | null
  >;
  findByEmail(email: string): Promise<UserSnapshot | null>;
  findByTpuId(tpuId: string): Promise<UserSnapshot | null>;
  create(data: CreateUserData): Promise<UserSnapshot>;
  updateFromSso(
    id: string,
    data: SsoProfileUpdate,
  ): Promise<UserSnapshot | null>;
  createFromSso(data: CreateUserData): Promise<UserSnapshot>;

  /**
   * Атомарно применяет изменение баллов/бонуса/уровня. Вызывается только
   * с данными, посчитанными UserAggregate (инварианты — в агрегате).
   * Должен выполняться в одной транзакции с записью PointsHistory.
   */
  applyPointsChange(userId: string, change: UserPointsChange): Promise<void>;
  changeLevel(userId: string, levelId: number | null): Promise<void>;
  /** Хэш пароля — только для аутентификации (не входит в UserSnapshot). */
  getPasswordHash(id: string): Promise<string | null>;
}
