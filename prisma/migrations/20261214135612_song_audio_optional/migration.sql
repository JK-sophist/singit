-- DropForeignKey
ALTER TABLE "Song" DROP CONSTRAINT "Song_audioId_fkey";

-- AlterTable
ALTER TABLE "Song" ALTER COLUMN "audioId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "Song" ADD CONSTRAINT "Song_audioId_fkey" FOREIGN KEY ("audioId") REFERENCES "MediaFile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
