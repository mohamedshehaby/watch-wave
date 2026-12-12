-- CreateTable
CREATE TABLE "UserPreferences" (
    "userId" TEXT NOT NULL,
    "language" VARCHAR(2),
    "startPage" TEXT NOT NULL DEFAULT 'home',
    "movieGenreIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "tvGenreIds" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "hideSpoilers" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPreferences_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "UserPreferences" ADD CONSTRAINT "UserPreferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

