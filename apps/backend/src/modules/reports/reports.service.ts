import { Injectable, BadRequestException, Logger } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import {
  POINTS_HISTORY_REPOSITORY,
  type PointsHistoryRepositoryPort,
} from "../../application/ports/repository-tokens";
import { PrismaService } from "../../infrastructure/persistence/prisma/prisma.service";

/**
 * ReportsService — экспорт бонусов физ-ры для кафедры ФФК (B-022).
 *
 * ТЗ FA.06.02/FA.06.03, P.03.01: выгрузка списка студентов с накопленным
 * physEdBonus за семестр в JSON/CSV/Excel.
 *
 * Семестр — период:
 *   autumn_2025 → 2025-09-01 .. 2026-01-31
 *   spring_2026 → 2026-02-01 .. 2026-06-30
 * Сумма «за семестр» — по записям PointsHistory entryType='phys_ed_bonus'
 * за период; «всего» — накопленный User.physEdBonus.
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    @Inject(POINTS_HISTORY_REPOSITORY)
    private readonly pointsHistory: PointsHistoryRepositoryPort,
    private readonly prisma: PrismaService,
  ) {}

  async physEdBonusReport(semester: string): Promise<PhysEdBonusRow[]> {
    const { from, to } = this.semesterRange(semester);

    // Сумма бонусов за семестр по пользователям (через порт, B-025).
    const sums = await this.pointsHistory.sumPhysEdBonusByUser(from, to);

    // Накопленный итог: все пользователи с physEdBonus > 0 или
    // с записями за семестр.
    const users = await this.prisma.user.findMany({
      where: {
        OR: [
          { physEdBonus: { gt: 0 } },
          { id: { in: Array.from(sums.keys()) } },
        ],
      },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        group: true,
        faculty: true,
        physEdBonus: true,
      },
    });

    return users.map((u) => ({
      userId: u.id,
      fullName: [u.lastName, u.firstName].filter(Boolean).join(" "),
      group: u.group ?? "—",
      email: u.email,
      semesterBonus: sums.get(u.id) ?? 0,
      totalBonus: Number(u.physEdBonus),
    }));
  }

  /** CSV с BOM (Excel открывает кириллицу корректно). */
  toCsv(rows: PhysEdBonusRow[]): string {
    const header = "ФИО;Группа;Email;Бонус за семестр;Всего накоплено";
    const lines = rows.map(
      (r) =>
        `${r.fullName};${r.group};${r.email};${r.semesterBonus};${r.totalBonus}`,
    );
    return "\uFEFF" + [header, ...lines].join("\r\n");
  }

  /** Excel через exceljs (Приложение C дорожной карты). */
  async toXlsx(rows: PhysEdBonusRow[]): Promise<Buffer> {
    // exceljs — тяжёлый CJS-модуль, импортируем лениво.
    const ExcelJS = (await import("exceljs")) as any;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Сибирские львы · ТПУ";
    const sheet = workbook.addWorksheet("Бонусы физ-ра");

    sheet.columns = [
      { header: "ФИО", key: "fullName", width: 32 },
      { header: "Группа", key: "group", width: 12 },
      { header: "Email", key: "email", width: 28 },
      { header: "Бонус за семестр", key: "semesterBonus", width: 18 },
      { header: "Всего накоплено", key: "totalBonus", width: 18 },
    ];
    sheet.getRow(1).font = { bold: true };
    for (const row of rows) {
      sheet.addRow(row);
    }

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  private semesterRange(semester: string): { from: Date; to: Date } {
    const match = /^(autumn|spring)_(\d{4})$/.exec(semester ?? "");
    if (!match) {
      throw new BadRequestException(
        "Некорректный семестр: ожидается autumn_2025 или spring_2026",
      );
    }
    const [, season, yearStr] = match;
    const year = parseInt(yearStr, 10);
    if (season === "autumn") {
      return {
        from: new Date(Date.UTC(year, 8, 1)),
        to: new Date(Date.UTC(year + 1, 1, 1)),
      };
    }
    return {
      from: new Date(Date.UTC(year, 1, 1)),
      to: new Date(Date.UTC(year, 6, 1)),
    };
  }
}

export interface PhysEdBonusRow {
  userId: string;
  fullName: string;
  group: string;
  email: string;
  semesterBonus: number;
  totalBonus: number;
}
