import { Module } from "@nestjs/common";
import { TeamsController } from "./teams.controller";
import { TeamsService } from "./teams.service";
import { AuthModule } from "../auth/auth.module";

/**
 * TeamsModule — HTTP-модуль команд (B-031).
 */
@Module({
  imports: [AuthModule],
  controllers: [TeamsController],
  providers: [TeamsService],
})
export class TeamsModule {}
