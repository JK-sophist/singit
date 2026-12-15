-- 검수 P2-01: 게시물의 최종 게시 상태를 '모든 제재 원인'에서 계산한다.
-- 제재 원인: (1) 운영자 직접 숨김(adminHidden/adminRemoved) (2) 게시중단·소명 중인 신고(status taken-down, appealed)
-- (3) 커버만: 검토 중인 신고(reviewing) → 'reported'(목소리 수 제외)

-- AlterTable
ALTER TABLE "Song" ADD COLUMN     "adminHidden" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Cover" ADD COLUMN     "adminRemoved" BOOLEAN NOT NULL DEFAULT false;

-- 기존 기록 구분: 지금 내려가 있는데 그 원인이 될 신고 제재가 없으면, 운영자가 직접 내린 것으로 본다(현재 노출 상태 유지).
UPDATE "Song" s SET "adminHidden" = true
WHERE s."moderationStatus" = 'taken-down'
  AND NOT EXISTS (SELECT 1 FROM "Report" r WHERE r."songId" = s.id AND r.status IN ('taken-down', 'appealed'));

UPDATE "Cover" c SET "adminRemoved" = true
WHERE c.status = 'removed'
  AND NOT EXISTS (SELECT 1 FROM "Report" r WHERE r."coverId" = c.id AND r.status IN ('taken-down', 'appealed'));

-- 기존 불일치 바로잡기(더 엄격한 쪽으로만): 게시중단·소명 중인 신고가 남아 있는데 공개돼 있던 게시물은 내린다.
-- 바꾼 게시물마다 감사 로그를 남긴다(시스템, 마이그레이션). 공개로 바꾸는 방향의 정정은 하지 않는다.
WITH fixed AS (
  UPDATE "Song" s SET "moderationStatus" = 'taken-down'
  WHERE s."moderationStatus" = 'active'
    AND EXISTS (SELECT 1 FROM "Report" r WHERE r."songId" = s.id AND r.status IN ('taken-down', 'appealed'))
  RETURNING s.id
)
INSERT INTO "AuditLog" ("id", "actorId", "actorLabel", "actorRole", "action", "targetType", "targetId", "fromState", "toState", "reason", "meta")
SELECT 'mig_p2_01_song_' || id, NULL, '시스템', 'system', 'song.moderate', 'song', id, 'active', 'taken-down',
       '게시중단·소명 중인 신고가 남아 있어 비공개로 정정(제재 원인 합산 도입)', '{"migration":"20261215010000_moderation_sources"}'::jsonb
FROM fixed;

WITH fixed AS (
  UPDATE "Cover" c SET status = 'removed'
  WHERE c.status <> 'removed'
    AND EXISTS (SELECT 1 FROM "Report" r WHERE r."coverId" = c.id AND r.status IN ('taken-down', 'appealed'))
  RETURNING c.id
)
INSERT INTO "AuditLog" ("id", "actorId", "actorLabel", "actorRole", "action", "targetType", "targetId", "fromState", "toState", "reason", "meta")
SELECT 'mig_p2_01_cover_' || id, NULL, '시스템', 'system', 'cover.moderate', 'cover', id, NULL, 'removed',
       '게시중단·소명 중인 신고가 남아 있어 내림으로 정정(제재 원인 합산 도입)', '{"migration":"20261215010000_moderation_sources"}'::jsonb
FROM fixed;

WITH fixed AS (
  UPDATE "Cover" c SET status = 'reported'
  WHERE c.status = 'valid'
    AND EXISTS (SELECT 1 FROM "Report" r WHERE r."coverId" = c.id AND r.status = 'reviewing')
  RETURNING c.id
)
INSERT INTO "AuditLog" ("id", "actorId", "actorLabel", "actorRole", "action", "targetType", "targetId", "fromState", "toState", "reason", "meta")
SELECT 'mig_p2_01_cover_r_' || id, NULL, '시스템', 'system', 'cover.moderate', 'cover', id, 'valid', 'reported',
       '검토 중인 신고가 남아 있어 검토 표시로 정정(제재 원인 합산 도입)', '{"migration":"20261215010000_moderation_sources"}'::jsonb
FROM fixed;
