/**
 * Level — доменная сущность уровня программы «Сибирские львы» (B-019).
 *
 * Уровень — порог lifetimePoints + приз + бонусный процент физ-ры.
 * LevelUpHandler ищет максимальный уровень, чей minPoints ≤ баланса.
 */

export interface LevelState {
  id: number;
  name: string;
  code: string | null;
  minPoints: number;
  bonusPercent: number;
  prize: string | null;
  color: string;
  description: string | null;
}

export class Level {
  constructor(private readonly state: LevelState) {}

  get id(): number {
    return this.state.id;
  }

  get name(): string {
    return this.state.name;
  }

  get code(): string | null {
    return this.state.code;
  }

  get minPoints(): number {
    return this.state.minPoints;
  }

  get bonusPercent(): number {
    return this.state.bonusPercent;
  }

  get prize(): string | null {
    return this.state.prize;
  }

  get color(): string {
    return this.state.color;
  }

  get description(): string | null {
    return this.state.description;
  }

  /** Достигнут ли уровень при данном балансе. */
  isReached(lifetimePoints: number): boolean {
    return this.state.minPoints <= lifetimePoints;
  }

  /**
   * Максимальный достигнутый уровень (или null, если список пуст).
   * Уровни должны быть отсортированы по minPoints по возрастанию.
   */
  static highestReached(levels: Level[], lifetimePoints: number): Level | null {
    let result: Level | null = null;
    for (const level of levels) {
      if (level.isReached(lifetimePoints)) {
        result = level;
      }
    }
    return result ?? levels[0] ?? null;
  }

  /**
   * Все уровни строго выше данного (для выдачи призов за «пропущенные»
   * уровни, B-019: переход сразу через несколько порогов).
   */
  static levelsAbove(levels: Level[], fromId: number | null): Level[] {
    if (fromId == null) return levels;
    const current = levels.find((l) => l.id === fromId);
    if (!current) return levels;
    return levels.filter((l) => l.minPoints > current.minPoints);
  }
}
