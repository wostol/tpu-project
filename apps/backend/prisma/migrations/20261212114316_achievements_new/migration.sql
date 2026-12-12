-- CreateEnum
CREATE TYPE "AchievementForm" AS ENUM ('cup', 'medal', 'badge', 'plaque');

-- DropIndex
DROP INDEX "UserAchievement_userId_achievementId_key";

-- AlterTable
ALTER TABLE "Achievement" ADD COLUMN     "form" "AchievementForm" NOT NULL DEFAULT 'badge',
ADD COLUMN     "seasonal" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "tagline" TEXT;

-- AlterTable
ALTER TABLE "UserAchievement" ADD COLUMN     "semester" TEXT;
