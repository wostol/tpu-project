/*
  Warnings:

  - A unique constraint covering the columns `[itemId,sizeId,colorId]` on the table `ShopItemVariant` will be added. If there are existing duplicate values, this will fail.

*/
-- DropIndex
DROP INDEX "ShopItemVariant_itemId_sizeId_key";

-- AlterTable
ALTER TABLE "ShopItemVariant" ADD COLUMN     "colorId" INTEGER;

-- CreateTable
CREATE TABLE "Color" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hex" TEXT NOT NULL DEFAULT '#CCCCCC',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Color_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Color_code_key" ON "Color"("code");

-- CreateIndex
CREATE UNIQUE INDEX "ShopItemVariant_itemId_sizeId_colorId_key" ON "ShopItemVariant"("itemId", "sizeId", "colorId");

-- AddForeignKey
ALTER TABLE "ShopItemVariant" ADD CONSTRAINT "ShopItemVariant_colorId_fkey" FOREIGN KEY ("colorId") REFERENCES "Color"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
