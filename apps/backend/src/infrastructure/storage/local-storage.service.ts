/**
 * LocalStorageService — файлы на диске (текущий режим, I-003 fallback).
 *
 * Кладёт файлы в {cwd}/uploads/{folder}/, раздаёт их тот же
 * ServeStaticModule из app.module.ts. Это то, что работает прямо
 * сейчас — S3 активируется флагом S3_ENABLED (см. storage.module.ts).
 */
import { Injectable } from "@nestjs/common";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import { join, basename, dirname, resolve } from "node:path";
import type { StoragePort, StoredFile, UploadedFile } from "./storage.port";

/** Разрешённые расширения (S-безопасность: не дать залить .html/.exe). */
const ALLOWED_EXT = new Set([
  ".webp",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".svg",
  ".xlsx",
  ".csv",
  ".pdf",
]);

/** Лимит размера — 10 МБ. */
const MAX_SIZE = 10 * 1024 * 1024;

@Injectable()
export class LocalStorageService implements StoragePort {
  readonly isRemote = false;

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

    const dir = join(process.cwd(), "uploads", safeFolder);
    await mkdir(dir, { recursive: true });
    await writeFile(join(process.cwd(), "uploads", key), file.buffer);

    return { key, publicUrl: `/uploads/${key}` };
  }

  /** Р3 (F-130): URL для сохранённого ключа (ServeStatic отдаёт uploads/). */
  publicUrlOf(key: string | null): string | null {
    return key ? `/uploads/${key}` : null;
  }

  async delete(keyOrUrl: string): Promise<void> {
    // Принимаем и ключ, и полный /uploads/... URL — чистим путь.
    const key = keyOrUrl.replace(/^.*\/uploads\//, "");
    const fullPath = resolve(process.cwd(), "uploads", key);
    // Guard: не вылезаем за пределы uploads/ (path traversal).
    const uploadsRoot = resolve(process.cwd(), "uploads");
    if (!fullPath.startsWith(uploadsRoot + "/")) return;
    try {
      await unlink(fullPath);
    } catch {
      /* файла нет — ок (идемпотентность) */
    }
  }

  private extensionOf(name: string): string {
    const idx = name.lastIndexOf(".");
    return idx === -1 ? "" : name.slice(idx).toLowerCase();
  }
}

export { ALLOWED_EXT, MAX_SIZE };
