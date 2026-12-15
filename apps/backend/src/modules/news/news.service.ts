import {
  Injectable,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { Inject } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../infrastructure/persistence/prisma/prisma.service";
import {
  STORAGE_PORT,
  type StoragePort,
} from "../../infrastructure/storage/storage.port";
import type { CreateNewsDto, UpdateNewsDto } from "./dto/news.dto";

/**
 * NewsService — query/CRUD-сервис новостей (Этап Р3, F-131 / B-202;
 * админ-CRUD — Этап Р4, B-202).
 *
 * Карточки новостей показываются в ленте мероприятий (D1): заголовок,
 * дата публикации, анонс. Полное тело — на будущее (страница новости).
 *
 * B-025: тонкий контентный справочник без доменных инвариантов —
 * читаем Prisma напрямую (паттерн PickupPointsService). Управление —
 * через Swagger UI / curl (админ-сайта нет — дорожная карта, B-023),
 * каждое действие админа пишется в AuditLog (@Audit + AuditInterceptor).
 *
 * Отдаются ТОЛЬКО опубликованные посты: закреплённые сверху,
 * далее по дате публикации (новые раньше).
 */
@Injectable()
export class NewsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async listPublished(limit: number = 20) {
    const posts = await this.prisma.newsPost.findMany({
      where: { status: "published" },
      orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }],
      take: Math.min(Math.max(1, limit), 50),
      select: {
        id: true,
        title: true,
        slug: true,
        excerpt: true,
        coverKey: true,
        pinned: true,
        publishedAt: true,
      },
    });
    return posts.map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      excerpt: p.excerpt,
      // Р3 (D2): NULL обложки → фронт рисует фолбэк (стиль ленты).
      coverUrl: this.storage.publicUrlOf(p.coverKey),
      pinned: p.pinned,
      publishedAt: p.publishedAt?.toISOString() ?? null,
    }));
  }

  // ─── Админ-CRUD (B-202, Этап Р4) ────────────────────────────────────────

  /** Список для админа: включая черновики, новые сверху. */
  async listForAdmin() {
    const posts = await this.prisma.newsPost.findMany({
      orderBy: [{ pinned: "desc" }, { createdAt: "desc" }],
      include: {
        author: {
          select: { id: true, firstName: true, lastName: true, username: true },
        },
      },
    });
    return posts.map((p) => ({
      id: p.id,
      title: p.title,
      slug: p.slug,
      excerpt: p.excerpt,
      body: p.body,
      coverUrl: this.storage.publicUrlOf(p.coverKey),
      status: p.status,
      publishedAt: p.publishedAt?.toISOString() ?? null,
      pinned: p.pinned,
      authorId: p.authorId,
      authorName: p.author
        ? [p.author.lastName, p.author.firstName].filter(Boolean).join(" ") ||
          p.author.username ||
          null
        : null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));
  }

  /**
   * Создание (B-202). Статус published → publishedAt = сейчас, если не
   * задан явно (публикация «задним числом» разрешена — поле в DTO).
   */
  async create(dto: CreateNewsDto, authorId: string) {
    const slug = dto.slug?.trim() || this.slugify(dto.title);
    const data: Prisma.NewsPostCreateInput = {
      title: dto.title,
      slug: await this.uniqueSlug(slug),
      excerpt: dto.excerpt,
      body: dto.body,
      coverKey: dto.coverKey ?? null,
      status: dto.status ?? "draft",
      pinned: dto.pinned ?? false,
      author: { connect: { id: authorId } },
    };
    if (data.status === "published") {
      data.publishedAt = dto.publishedAt
        ? new Date(dto.publishedAt)
        : new Date();
    } else if (dto.publishedAt) {
      data.publishedAt = new Date(dto.publishedAt);
    }
    return this.prisma.newsPost.create({ data });
  }

  /** Обновление (B-202): публикация проставляет publishedAt, если пусто. */
  async update(id: number, dto: UpdateNewsDto) {
    const existing = await this.prisma.newsPost.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Новость не найдена");

    const data: Prisma.NewsPostUpdateInput = {};
    if (dto.title != null) data.title = dto.title;
    if (dto.excerpt != null) data.excerpt = dto.excerpt;
    if (dto.body != null) data.body = dto.body;
    if (dto.coverKey !== undefined) data.coverKey = dto.coverKey;
    if (dto.pinned != null) data.pinned = dto.pinned;
    if (dto.slug != null && dto.slug !== existing.slug) {
      data.slug = await this.uniqueSlug(this.slugify(dto.slug) || dto.slug);
    }
    if (dto.status != null) {
      data.status = dto.status;
      if (
        dto.status === "published" &&
        !dto.publishedAt &&
        !existing.publishedAt
      ) {
        // Публикация впервые — фиксируем дату (даты фактов не выдумываем).
        data.publishedAt = new Date();
      }
    }
    if (dto.publishedAt !== undefined) {
      data.publishedAt = dto.publishedAt ? new Date(dto.publishedAt) : null;
    }

    try {
      return await this.prisma.newsPost.update({ where: { id }, data });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        throw new ConflictException("Новость с таким slug уже существует");
      }
      throw err;
    }
  }

  /** Удаление (B-202): контентная сущность без FK-истории — сносится. */
  async remove(id: number) {
    const existing = await this.prisma.newsPost.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("Новость не найдена");
    await this.prisma.newsPost.delete({ where: { id } });
    return { success: true };
  }

  /**
   * Slug из заголовка: транслитерация RU→lat, нижний регистр, дефисы.
   * «Открытый кубок института» → «otkrytyy-kubok-instituta».
   */
  private slugify(text: string): string {
    const map: Record<string, string> = {
      а: "a",
      б: "b",
      в: "v",
      г: "g",
      д: "d",
      е: "e",
      ё: "e",
      ж: "zh",
      з: "z",
      и: "i",
      й: "y",
      к: "k",
      л: "l",
      м: "m",
      н: "n",
      о: "o",
      п: "p",
      р: "r",
      с: "s",
      т: "t",
      у: "u",
      ф: "f",
      х: "h",
      ц: "ts",
      ч: "ch",
      ш: "sh",
      щ: "sch",
      ъ: "",
      ы: "y",
      ь: "",
      э: "e",
      ю: "yu",
      я: "ya",
    };
    return (
      text
        .toLowerCase()
        .split("")
        .map((ch) => (map[ch] !== undefined ? map[ch] : ch))
        .join("")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 200) || `news-${Date.now()}`
    );
  }

  /** UNIQUE slug: занят → добавляем числовой суффикс (-2, -3, …). */
  private async uniqueSlug(base: string): Promise<string> {
    let candidate = base;
    let n = 2;
    // Занятость проверяем запросом (не rely на P2002): суффикс честный.
    while (
      await this.prisma.newsPost.findUnique({ where: { slug: candidate } })
    ) {
      candidate = `${base}-${n++}`;
    }
    return candidate;
  }
}
