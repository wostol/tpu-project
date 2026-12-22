import { Injectable } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import {
  LEVELS_REPOSITORY,
  type LevelsRepositoryPort,
} from "../../application/ports/repository-tokens";
import type { Level } from "../../domain/level/level.entity";
import { LevelResponseDto } from "./dto/level-response.dto";

/**
 * LevelsService — список уровней (query, B-025: через порт).
 */
@Injectable()
export class LevelsService {
  constructor(
    @Inject(LEVELS_REPOSITORY) private readonly levels: LevelsRepositoryPort,
  ) {}

  async getLevels(): Promise<LevelResponseDto[]> {
    const levels = await this.levels.findAll();
    return levels.map((l) => this.toResponse(l));
  }

  private toResponse(level: Level): LevelResponseDto {
    return {
      id: level.id,
      name: level.name,
      minPoints: level.minPoints,
      description: level.description,
      bonusPercent: level.bonusPercent,
      prize: level.prize,
      color: level.color,
      code: level.code,
    };
  }
}
