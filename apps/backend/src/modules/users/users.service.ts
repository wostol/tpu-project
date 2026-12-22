import { Injectable, NotFoundException } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import {
  EVENTS_REPOSITORY,
  USERS_REPOSITORY,
  type EventsRepositoryPort,
  type UsersRepositoryPort,
} from "../../application/ports/repository-tokens";
import type { UserProfile } from "../../application/ports/repositories/users.repository.port";
import type { UserRole } from "../../common/interfaces/auth-user.interface";

/**
 * UsersService — auth-чек и профиль (query, B-025: через порты).
 */
@Injectable()
export class UsersService {
  constructor(
    @Inject(USERS_REPOSITORY) private readonly users: UsersRepositoryPort,
    @Inject(EVENTS_REPOSITORY) private readonly events: EventsRepositoryPort,
  ) {}

  /** Профиль с registeredEvents — для GET /api/user/me. */
  async getCurrentUser(userId: string): Promise<Record<string, unknown>> {
    const user = await this.users.findProfileById(userId);
    if (!user) throw new NotFoundException("Пользователь не найден");
    const registeredEvents = await this.events.findRegisteredEventIds(userId);
    return this.toResponse(user, Array.from(registeredEvents));
  }

  /** Auth-чек для apiClient.checkAuthAndRefresh(). */
  async findById(userId: string): Promise<Record<string, unknown> | null> {
    const user = await this.users.findProfileById(userId);
    return user ? this.toResponse(user, undefined) : null;
  }

  private toResponse(
    user: UserProfile,
    registeredEvents: number[] | undefined,
  ): Record<string, unknown> {
    const middleName = user.middleName ?? "";
    const name = [user.lastName, user.firstName, middleName]
      .filter(Boolean)
      .join(" ");
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      middleName: user.middleName,
      name,
      username: user.username,
      role: user.role as UserRole,
      group: user.group,
      faculty: user.faculty,
      totalPoints: user.totalPoints,
      lifetimePoints: user.lifetimePoints, // задача 2
      physEdBonus: user.physEdBonus, // B-016
      // B-016: личный % дублирования в физ-ру (снимок с уровня;
      // 0 = уровень не зафиксирован, проценты считаются динамически).
      physEdBonusPercent: user.physEdBonusPercent,
      currentLevelId: user.currentLevelId,
      ...(registeredEvents ? { registeredEvents } : {}),
    };
  }
}
