import { Injectable } from "@nestjs/common";
import { Inject } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/persistence/prisma/prisma.service";
import { STORAGE_PORT, type StoragePort } from "../../infrastructure/storage/storage.port";

/**
 * NewsService — query-сервис новостей (Этап Р3, F-131 / B-202).
 *
 * Карточки новостей показываются в ленте мероприятий (D1): заголовок,
 * дата публикации, анонс. Полное тело — на будущее (страница новости).
 *
 * B-025: тонкий контентный справочник без доменных инвариантов —
 * читаем Prisma напрямую (паттерн PickupPointsService).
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
}
