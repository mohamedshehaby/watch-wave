-- CreateTable
CREATE TABLE "TitleNote" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "posterPath" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TitleNote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TitleNote_userId_updatedAt_idx" ON "TitleNote"("userId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TitleNote_userId_mediaType_tmdbId_key" ON "TitleNote"("userId", "mediaType", "tmdbId");

-- AddForeignKey
ALTER TABLE "TitleNote" ADD CONSTRAINT "TitleNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
