-- 같은 영상 판별 키(videoKey). youtu.be/ID 와 youtube.com/watch?v=ID 를 같은 영상으로 본다.
-- 기존 행은 데이터 손실 없이 'url:' + 주소로 채운다(새 등록은 서버가 영상 ID 기반 키를 계산).

-- DropIndex
DROP INDEX "Cover_songId_url_key";

-- AlterTable
ALTER TABLE "Cover" ADD COLUMN "videoKey" TEXT;
UPDATE "Cover" SET "videoKey" = 'url:' || "url" WHERE "videoKey" IS NULL;
ALTER TABLE "Cover" ALTER COLUMN "videoKey" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Cover_songId_videoKey_key" ON "Cover"("songId", "videoKey");
