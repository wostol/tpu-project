/**
 * StorageModule — привязка порта хранилища (I-003).
 *
 * S3_ENABLED=true  → S3StorageService (MinIO/S3, см. s3-storage.service.ts)
 * S3_ENABLED=false → LocalStorageService (uploads/, текущее поведение)
 *
 * Global: STORAGE_PORT доступен везде без импорта модуля.
 *
 * Подключение загрузки картинок в контроллере (когда будете готовы):
 *
 *   @Post('items/:id/image')
 *   @UseInterceptors(FileInterceptor('file'))
 *   async uploadImage(@UploadedFile() file: Express.Multer.File) {
 *     const stored = await this.storage.upload(
 *       { buffer: file.buffer, originalName: file.originalname,
 *         mimetype: file.mimetype },
 *       'shop',
 *     );
 *     return { imageUrl: stored.publicUrl };
 *   }
 */
import { Global, Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { STORAGE_PORT, type StoragePort } from "./storage.port";
import { LocalStorageService } from "./local-storage.service";
import { S3StorageService } from "./s3-storage.service";

@Global()
@Module({
  imports: [ConfigModule],
  providers: [
    LocalStorageService,
    S3StorageService,
    {
      provide: STORAGE_PORT,
      inject: [ConfigService, LocalStorageService, S3StorageService],
      useFactory: (
        config: ConfigService,
        local: LocalStorageService,
        s3: S3StorageService,
      ): StoragePort =>
        config.get<boolean>("storage.enabled") ? s3 : local,
    },
  ],
  exports: [STORAGE_PORT],
})
export class StorageModule {}
