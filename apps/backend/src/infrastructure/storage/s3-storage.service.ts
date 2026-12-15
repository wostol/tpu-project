/**
 * S3StorageService — MinIO/S3-хранилище (I-003, ТЗ TS.02.02).
 *
 * Активация (всё уже «заряжено», код менять не нужно):
 *   1. `docker compose -f docker/docker-compose.dev.yml up -d minio`
 *      (контейнер поднимает MinIO и создаёт бакет `tpu-shop`)
 *   2. В apps/backend/.env:
 *        S3_ENABLED=true
 *        S3_ENDPOINT=http://localhost:9000
 *        S3_PUBLIC_URL=http://localhost:9000/tpu-shop   ← видит фронтенд
 *        S3_ACCESS_KEY=minioadmin
 *        S3_SECRET_KEY=minioadmin
 *        S3_BUCKET=tpu-shop
 *   3. Перезапуск бэкенда.
 *
 * В ShopItem.image хранится полный публичный URL — фронтендный
 * imageUrl() уже умеет его отдавать без изменений (дорожная карта,
 * I-003, п.5).
 *
 * Внутренний endpoint и публичный URL разделены: в dev они оба
 * localhost:9000, в проде бэкенд ходит в MinIO по внутренней docker-сети
 * (http://minio:9000), а фронтенду отдаётся публичный домен
 * (https://static.example.com).
 */
import { Injectable, OnModuleInit } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { StoragePort, StoredFile, UploadedFile } from "./storage.port";
import { ALLOWED_EXT, MAX_SIZE } from "./local-storage.service";

@Injectable()
export class S3StorageService implements StoragePort, OnModuleInit {
  readonly isRemote = true;
  private client!: S3Client;

  constructor(private readonly config: ConfigService) {}

  private get bucket(): string {
    return this.config.get<string>("storage.bucket") ?? "tpu-shop";
  }

  private get publicUrlBase(): string {
    return (this.config.get<string>("storage.publicUrl") ?? "").replace(
      /\/$/,
      "",
    );
  }

  onModuleInit(): void {
    const endpoint = this.config.get<string>("storage.endpoint");
    this.client = new S3Client({
      endpoint,
      region: this.config.get<string>("storage.region") ?? "us-east-1",
      forcePathStyle: true, // MinIO требует path-style: /bucket/key
      credentials: {
        accessKeyId: this.config.get<string>("storage.accessKey") ?? "",
        secretAccessKey: this.config.get<string>("storage.secretKey") ?? "",
      },
    });
  }

  async upload(file: UploadedFile, folder: string): Promise<StoredFile> {
    if (file.buffer.length > MAX_SIZE) {
      throw new Error("Файл больше 10 МБ");
    }
    const ext = this.extensionOf(file.originalName);
    if (!ALLOWED_EXT.has(ext)) {
      throw new Error(`Расширение ${ext} не разрешено`);
    }

    const safeFolder = folder.replace(/[^a-z0-9_-]/gi, "") || "misc";
    const base =
      basename(file.originalName, ext)
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "-")
        .slice(0, 60) || "file";
    const key = `${safeFolder}/${base}-${Date.now()}${ext}`;

    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: file.buffer,
        ContentType: file.mimetype || "application/octet-stream",
        // Кэширование картинок на CDN/браузере (год, immutable — имя
        // уникально из-за Date.now()).
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );

    return { key, publicUrl: `${this.publicUrlBase}/${key}` };
  }

  /** Р3 (F-130): URL для сохранённого ключа (public-бакет). */
  publicUrlOf(key: string | null): string | null {
    return key ? `${this.publicUrlBase}/${key}` : null;
  }

  async delete(keyOrUrl: string): Promise<void> {
    // Принимаем и ключ, и полный URL.
    const key = keyOrUrl.replace(`${this.publicUrlBase}/`, "");
    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      );
    } catch {
      /* идемпотентно: несуществующий ключ — не ошибка */
    }
  }

  private extensionOf(name: string): string {
    const idx = name.lastIndexOf(".");
    return idx === -1 ? "" : name.slice(idx).toLowerCase();
  }
}

/** Локально объявлен, чтобы не тянуть node:path в этот файл. */
function basename(name: string, ext: string): string {
  return name.slice(0, name.length - ext.length);
}
