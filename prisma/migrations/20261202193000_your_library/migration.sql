-- CreateEnum
CREATE TYPE "WatchState" AS ENUM ('WATCHLIST', 'WATCHED');

-- CreateTable
CREATE TABLE "WatchStatus" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "posterPath" TEXT,
    "status" "WatchState" NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WatchStatus_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rating" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "posterPath" TEXT,
    "value" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Rating_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EpisodeWatch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "showId" INTEGER NOT NULL,
    "seasonNumber" INTEGER NOT NULL,
    "episodeNumber" INTEGER NOT NULL,
    "watchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EpisodeWatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecentView" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "mediaType" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "summary" JSONB NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecentView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WatchStatus_userId_status_updatedAt_idx" ON "WatchStatus"("userId", "status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "WatchStatus_userId_mediaType_tmdbId_key" ON "WatchStatus"("userId", "mediaType", "tmdbId");

-- CreateIndex
CREATE INDEX "Rating_userId_updatedAt_idx" ON "Rating"("userId", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Rating_userId_mediaType_tmdbId_key" ON "Rating"("userId", "mediaType", "tmdbId");

-- CreateIndex
CREATE INDEX "EpisodeWatch_userId_watchedAt_idx" ON "EpisodeWatch"("userId", "watchedAt");

-- CreateIndex
CREATE UNIQUE INDEX "EpisodeWatch_userId_showId_seasonNumber_episodeNumber_key" ON "EpisodeWatch"("userId", "showId", "seasonNumber", "episodeNumber");

-- CreateIndex
CREATE INDEX "RecentView_userId_viewedAt_idx" ON "RecentView"("userId", "viewedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecentView_userId_mediaType_tmdbId_key" ON "RecentView"("userId", "mediaType", "tmdbId");

-- AddForeignKey
ALTER TABLE "WatchStatus" ADD CONSTRAINT "WatchStatus_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EpisodeWatch" ADD CONSTRAINT "EpisodeWatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecentView" ADD CONSTRAINT "RecentView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Prisma cannot express CHECK constraints; a rating is always 1-10.
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_value_check" CHECK ("value" BETWEEN 1 AND 10);
