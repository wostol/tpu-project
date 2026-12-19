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
  /** КОД роли (Role.code) — репозиторий резолвит FK roleId → код. */
  role: string;
  group: string | null;
  faculty: string | null;
  totalPoints: number;
  lifetimePoints: number;
  physEdBonus: number;
  /** Личный % бонуса физ-ры — снимок с уровня (0 = не зафиксирован). */
  physEdBonusPercent: number;
  currentLevelId: number | null;
  /** Дата регистрации — пилюля «В клубе с …» в шапке ЛК. */
  createdAt: Date;
  /** Р3 (F-133, D10): факт согласия на обработку ПДн (NULL = не давал). */
  pdConsentAt: Date | null;
  pdConsentVersion: string | null;
  pdConsentSource: string | null;
}

/**
 * UsersRepositoryPort — порт репозитория пользователей (B-025).
 *
 * Контракт: возвращает доменные сущности/снапшоты, не Prisma-модели.
 */
/**
 * Изменение балансов — ТОЛЬКО дельтами (аудит, критический дефект К1).
 *
 * Раньше порт принимал АБСОЛЮТНЫЕ значения, посчитанные агрегатом по
 * снапшоту: два параллельных checkout читали один баланс и оба писали
 * «свою» версию — двойное списание. Теперь репозиторий применяет
 * ОТНОСИТЕЛЬНЫЕ изменения:
 *   • totalPointsDelta < 0 — списание с guard «баланс ≥ |дельта|» на уровне
 *     UPDATE (нехватка → доменная ошибка, транзакция откатывается);
 *   • totalPointsDelta > 0 — начисление/возврат инкрементом (lost update
 *     невозможен);
 *   • lifetimePointsDelta ≥ 0 — уровень никогда не падает (B-026);
 *   • physEdBonusDelta > 0 — бонус физ-ры только растёт (B-016).
 * Инварианты (достаточность баланса и т.д.) по-прежнему проверяет
 * UserAggregate по снапшоту — БД-guard является второй линией обороны.
 */
export interface UserPointsChange {
  /** Дельта текущего баланса: < 0 — списание (guarded), > 0 — начисление. */
  totalPointsDelta: number;
  /** Дельта lifetime-баланса: ≥ 0 (уровень не падает от покупок). */
  lifetimePointsDelta: number;
  /** Дельта накопленного бонуса физ-ры: > 0. */
  physEdBonusDelta?: number;
  /** Зафиксировать уровень (делает LevelUpHandler через отдельный метод). */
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
  /** КОД роли (USER | ADMIN | PF) — репозиторий сам резолвит в roleId FK. */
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
   * Атомарно применяет ИЗМЕНЕНИЕ (дельту) балансов/бонуса/уровня. Вызывается
   * только с дельтами, посчитанными UserAggregate (инварианты — в агрегате;
   * списание дополнительно защищено guard-условием в БД). Должен выполняться
   * в одной транзакции с записью PointsHistory.
   */
  applyPointsChange(userId: string, change: UserPointsChange): Promise<void>;
  /**
   * Р3 (F-133, D10): зафиксировать согласие на обработку ПДн — дата,
   * версия текста и источник (плашка при первом входе). Идемпотентно:
   * повторный вызов не затирает первый факт.
   */
  recordPdConsent(
    userId: string,
    consent: { version: string; source: string },
  ): Promise<{ at: Date; version: string; source: string }>;
  /**
   * B-019 + B-016: зафиксировать уровень пользователя и снимок его %
   * бонуса физ-ры (LevelUpHandler передаёт bonusPercent нового уровня).
   */
  changeLevel(
    userId: string,
    levelId: number | null,
    levelBonusPercent?: number | null,
  ): Promise<void>;
  /** Хэш пароля — только для аутентификации (не входит в UserSnapshot). */
  getPasswordHash(id: string): Promise<string | null>;
}
