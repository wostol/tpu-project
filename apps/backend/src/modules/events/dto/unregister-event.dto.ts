import { IsOptional, IsString, MaxLength } from "class-validator";

/**
 * Г-3 (контракт «Мои мероприятия», ТЗ §7): DELETE /events/:id/unregister
 * принимает НЕОБЯЗАТЕЛЬНОЕ тело { cancelReason } — быстрая причина отписки
 * из модального окна («Получилось расписание», «Передумал» и т.п.).
 *
 * Тело можно не присылать вовсе или прислать {} — отмена без причины
 * по-прежнему легальна (EventRegistration.cancelReason в схеме nullable);
 * ValidationPipe превращает отсутствующее тело в пустой экземпляр DTO.
 * Причина сохраняется в строке-истории (D6) и возвращается потом в
 * /events/my → userRegistration.cancelReason (группа «Отменённые записи»).
 */
export class UnregisterEventDto {
  /** Свободная причина отписки; пустая/отсутствующая = «без причины». */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  cancelReason?: string;
}
