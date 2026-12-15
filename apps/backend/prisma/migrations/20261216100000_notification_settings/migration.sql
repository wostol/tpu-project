-- Аудит apps-user-site (F4/F5): настройки уведомлений переносятся из
-- localStorage фронта в БД. Одна строка на (пользователь, канал, категория);
-- значения по умолчанию (email=true, push=false) сеет репозиторий при
-- первом чтении GET /profile/notification-settings — существующие
-- пользователи получают набор без ручной миграции данных.

-- CreateEnum
-- Enum type "NotificationChannel" is not represented in the database, because its values are used as strings.

CREATE TABLE "NotificationSetting" (
    "id" SERIAL NOT NULL,
    "userId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NotificationSetting_userId_channel_category_key" ON "NotificationSetting"("userId", "channel", "category");

-- CreateIndex
CREATE INDEX "NotificationSetting_userId_idx" ON "NotificationSetting"("userId");

-- AddForeignKey
ALTER TABLE "NotificationSetting" ADD CONSTRAINT "NotificationSetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
