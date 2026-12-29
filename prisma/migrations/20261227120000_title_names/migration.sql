-- CreateTable
CREATE TABLE "TitleName" (
    "mediaType" TEXT NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "locale" VARCHAR(2) NOT NULL,
    "title" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TitleName_pkey" PRIMARY KEY ("mediaType","tmdbId","locale")
);

