import { Module } from "@nestjs/common";
import { EventsController } from "./events.controller";
import { EventsAdminController } from "./events-admin.controller";
import { EventsQueryService } from "./events-query.service";
import { RegisterForEventUseCase } from "../../application/use-cases/events/register-for-event.use-case";
import { UnregisterFromEventUseCase } from "../../application/use-cases/events/unregister-from-event.use-case";
import { MarkAttendanceUseCase } from "../../application/use-cases/events/mark-attendance.use-case";
import { ScoringHandler } from "../../application/handlers/scoring.handler";
import { PhysEdBonusHandler } from "../../application/handlers/phys-ed-bonus.handler";
import { RepositoriesModule } from "../../infrastructure/persistence/prisma/repositories.module";
import { EventBusModule } from "../../infrastructure/events/event-bus.module";
import { AuthModule } from "../auth/auth.module";

/**
 * EventsModule — HTTP-модуль мероприятий (B-031).
 *
 * Контроллеры → use cases/query-сервис → порты (реализации —
 * RepositoriesModule). Побочные эффекты — через EventBusModule (B-024).
 */
@Module({
  imports: [RepositoriesModule, EventBusModule, AuthModule],
  controllers: [EventsController, EventsAdminController],
  providers: [
    EventsQueryService,
    RegisterForEventUseCase,
    UnregisterFromEventUseCase,
    MarkAttendanceUseCase,
    ScoringHandler,
    PhysEdBonusHandler,
  ],
  exports: [EventsQueryService],
})
export class EventsModule {}
