-- 검수 P2-02: 커버 조건 동의를 서버가 확인하고 기록한다.
-- 기존 커버는 동의 여부를 알 수 없으므로 'legacy-unknown'으로 두고, 동의 시각·조건은 비워 둔다(등록 시각으로 꾸며 채우지 않음).
-- 이후 새 커버는 코드가 항상 값을 넣어야 하므로 기본값을 없앤다.

-- CreateEnum
CREATE TYPE "CoverConsent" AS ENUM ('agreed', 'legacy-unknown');

-- AlterTable
ALTER TABLE "Cover" ADD COLUMN     "consent" "CoverConsent" NOT NULL DEFAULT 'legacy-unknown',
ADD COLUMN     "consentAt" TIMESTAMP(3),
ADD COLUMN     "consentTerms" TEXT,
ADD COLUMN     "consentTermsSha256" TEXT;

ALTER TABLE "Cover" ALTER COLUMN "consent" DROP DEFAULT;

-- 동의했다고 기록된 커버는 시각·조건 스냅샷이 반드시 있다
ALTER TABLE "Cover" ADD CONSTRAINT "Cover_consent_record_check"
  CHECK ("consent" <> 'agreed' OR ("consentAt" IS NOT NULL AND "consentTerms" IS NOT NULL AND "consentTermsSha256" IS NOT NULL));
