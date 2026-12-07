/**
 * ExportsProcessor — consumer очереди `exports` (I-002, B-022).
 *
 * Джоба GenerateExportJob → генерация Excel-отчёта физ-культурных
 * бонусов (ReportsService) ВНЕ HTTP-запроса: контроллер мгновенно
 * отвечает jobId, студент не смотрит на спиннер пока крутится exceljs.
 *
 * Результат кладётся в uploads/exports/{jobId}.xlsx (локальное
 * хранилище; в I-003 переедет в S3/MinIO через StorageService).
 *
 * Включение на контроллере (Фаза 3, когда будете готовы):
 *
 *   @Post('reports/phys-ed-bonus/async')
 *   @UseGuards(JwtAuthGuard, RolesGuard)
 *   async exportAsync(@CurrentUser() user, @Query() q) {
 *     const jobId = await this.queues.generateExport({
 *       requestedBy: user.id, reportType: 'phys-ed-bonus',
 *       params: { semester: q.semester },
 *     });
 *     return { jobId, status: 'queued' };
 *   }
 */
import { Inject, Injectable, Logger } from "@nestjs/common";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  NOTIFICATIONS_REPOSITORY,
  type NotificationsRepositoryPort,
} from "../../application/ports/repository-tokens";
import { ReportsService } from "../../modules/reports/reports.service";
import type { GenerateExportJob } from "./queue.constants";

@Injectable()
export class ExportsProcessor {
  private readonly logger = new Logger(ExportsProcessor.name);

  constructor(
    private readonly reports: ReportsService,
    @Inject(NOTIFICATIONS_REPOSITORY)
    private readonly notifications: NotificationsRepositoryPort,
  ) {}

  async handleGenerate(job: GenerateExportJob): Promise<string | null> {
    if (job.reportType !== "phys-ed-bonus") {
      throw new Error(`Неизвестный тип отчёта: ${job.reportType}`);
    }

    const semester = job.params.semester ?? "autumn_2025";
    const rows = await this.reports.physEdBonusReport(semester);
    const buffer = await this.reports.toXlsx(rows);

    // Фаза 3+ (I-003): заменить на storage.upload() → S3/MinIO.
    const dir = join(process.cwd(), "uploads", "exports");
    await mkdir(dir, { recursive: true });
    const fileName = `phys-ed-bonus_${semester}_${Date.now()}.xlsx`;
    const filePath = join(dir, fileName);
    await writeFile(filePath, buffer);

    this.logger.log(
      `[exports] отчёт ${job.reportType} готов: uploads/exports/${fileName} (${rows.length} строк)`,
    );

    // Уведомляем автора запроса, что файл готов.
    await this.notifications.create({
      userId: job.requestedBy,
      title: "Отчёт готов",
      message: `Отчёт «Бонусы физ-ры» (${semester}) готов: uploads/exports/${fileName}`,
      type: "export",
    }).catch((err) => {
      this.logger.warn(`Не удалось уведомить автора отчёта: ${err}`);
    });

    return `/uploads/exports/${fileName}`;
  }
}
