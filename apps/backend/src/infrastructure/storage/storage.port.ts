/**
 * StoragePort — порт хранилища файлов (I-003, ТЗ TS.02.02).
 *
 * Реализации:
 *   - LocalStorageService  (uploads/ + ServeStatic) — сейчас, по умолчанию
 *   - S3StorageService     (MinIO/S3)               — при S3_ENABLED=true
 *
 * Бизнес-код (контроллеры загрузки картинок, ExportsProcessor)
 * зависит только от этого порта — Dependency Inversion. Переезд
 * с локального диска на S3 = смена S3_ENABLED, без правок кода.
 */

/** DI-токен порта хранилища. */
export const STORAGE_PORT = "STORAGE_PORT";

export interface UploadedFile {
  /** Буфер файла. */
  buffer: Buffer;
  /** Оригинальное имя («hoodie.webp»). */
  originalName: string;
  /** MIME-тип («image/webp»). */
  mimetype: string;
}

export interface StoredFile {
  /** Ключ/путь в хранилище («shop/hoodie-1732893.webp»). */
  key: string;
  /**
   * Публичный URL для фронтенда:
   *   local — «/uploads/shop/hoodie-1732893.webp» (ServeStatic)
   *   S3    — «https://minio.example.com/tpu-shop/shop/…»
   * Фронтендный imageUrl() уже принимает и то, и другое.
   */
  publicUrl: string;
}

export interface StoragePort {
  /** Загрузить файл, вернуть публичный URL. */
  upload(file: UploadedFile, folder: string): Promise<StoredFile>;

  /**
   * Р3 (F-130): публичный URL для УЖЕ сохранённого ключа (обложки
   * мероприятий/новостей сохраняются отдельно от загрузки). Ключ может
   * быть NULL — тогда и URL NULL (фронт рисует фолбэк).
   */
  publicUrlOf(key: string | null): string | null;

  /**
   * Удалить файл по ключу или URL. Не бросает ошибку,
   * если файла уже нет (идемпотентно).
   */
  delete(keyOrUrl: string): Promise<void>;

  /** true — S3-режим (для /api/metrics и диагностики). */
  readonly isRemote: boolean;
}
