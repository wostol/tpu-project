import { Controller, Get } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse } from "@nestjs/swagger";
import { Public } from "../../common/decorators/public.decorator";
import { LevelsService } from "./levels.service";
import { LevelResponseDto } from "./dto/level-response.dto";

/**
 * LevelsController — публичный список уровней (B-031: modules/).
 *
 * @Public(): JwtAuthGuard глобальный, а правила программы видны и гостю.
 */
@ApiTags("levels")
@Controller("levels")
export class LevelsController {
  constructor(private readonly levelsService: LevelsService) {}

  @Get()
  @Public()
  @ApiOperation({ summary: "Список уровней программы лояльности" })
  @ApiResponse({
    status: 200,
    description: "Уровни, отсортированные по возрастанию порога",
    type: [LevelResponseDto],
  })
  async getLevels(): Promise<LevelResponseDto[]> {
    return this.levelsService.getLevels();
  }
}
