-- CreateTable
CREATE TABLE "PersonFollow" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "personId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "profilePath" TEXT,
    "knownForDepartment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PersonFollow_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PersonFollow_userId_createdAt_idx" ON "PersonFollow"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PersonFollow_userId_personId_key" ON "PersonFollow"("userId", "personId");

-- AddForeignKey
ALTER TABLE "PersonFollow" ADD CONSTRAINT "PersonFollow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

