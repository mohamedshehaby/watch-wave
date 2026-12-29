-- AlterTable
ALTER TABLE "UserPreferences" ADD COLUMN     "emailNewEpisodes" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "episodesCheckedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "EpisodeNotice" (
    "userId" TEXT NOT NULL,
    "showId" INTEGER NOT NULL,
    "seasonNumber" INTEGER NOT NULL,
    "episodeNumber" INTEGER NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EpisodeNotice_pkey" PRIMARY KEY ("userId","showId","seasonNumber","episodeNumber")
);

-- AddForeignKey
ALTER TABLE "EpisodeNotice" ADD CONSTRAINT "EpisodeNotice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

