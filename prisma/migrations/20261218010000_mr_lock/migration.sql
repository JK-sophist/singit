-- D-53: MR은 필수이고, 한 번이라도 권리 확인된 곡은 MR이 영구 고정된다.
-- 전체를 한 트랜잭션으로 묶는다: 중간에 실패해도 열 추가·이력 반영이 반쯤 남지 않는다(Prisma는 SQL 파일을 트랜잭션으로 감싸지 않음).
BEGIN;

-- 0) MR 없이 확인된 곡이 남아 있으면 아무것도 바꾸기 전에 멈춘다.
--    시연 곡이면 먼저 `npx tsx scripts/demo-mr-backfill.ts --apply`(기본은 미리보기). 실제 곡은 운영자가 판단한다(보완 요청 등).
--    실패한 뒤에는 `npx prisma migrate resolve --rolled-back 20261218010000_mr_lock`으로 기록을 풀고 다시 적용한다.
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM "Song" WHERE "rightsStatus" = 'confirmed' AND "mrId" IS NULL;
  IF n > 0 THEN
    RAISE EXCEPTION 'D-53: MR 없이 권리 확인된 곡이 %곡 있습니다. scripts/demo-mr-backfill.ts로 시연 곡을 보완한 뒤 다시 적용하세요.', n;
  END IF;
END $$;

-- 1) 고정 시각 열. 권리 상태(rightsStatus)와 별개로, 이후 보완 요청·게시중단·복구 상태에서도 남는다.
ALTER TABLE "Song" ADD COLUMN "mrLockedAt" TIMESTAMP(3);

-- 2) 기존 확인 이력 반영: 감사 로그의 첫 권리 확인 시각. 지금 confirmed인데 확인 기록이 없으면 이 마이그레이션 시각(UTC).
UPDATE "Song" s
SET "mrLockedAt" = COALESCE(
  (SELECT MIN(a."at") FROM "AuditLog" a WHERE a."targetType" = 'song' AND a."targetId" = s."id" AND a."action" = 'rights.confirm'),
  (now() AT TIME ZONE 'UTC')
)
WHERE s."rightsStatus" = 'confirmed'
   OR EXISTS (SELECT 1 FROM "AuditLog" a WHERE a."targetType" = 'song' AND a."targetId" = s."id" AND a."action" = 'rights.confirm');

-- 3) 권리 확인된 곡은 MR이 반드시 있다. 확인 대기·보완 요청 곡의 MR 없음은 허용한다(MR 필수 도입 전 데이터).
ALTER TABLE "Song" ADD CONSTRAINT "Song_confirmed_has_mr_check" CHECK ("rightsStatus" <> 'confirmed' OR "mrId" IS NOT NULL);

COMMIT;
