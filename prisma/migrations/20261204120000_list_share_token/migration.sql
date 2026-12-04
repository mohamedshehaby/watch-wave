-- AlterTable
ALTER TABLE "CustomList" ADD COLUMN     "shareToken" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "CustomList_shareToken_key" ON "CustomList"("shareToken");

