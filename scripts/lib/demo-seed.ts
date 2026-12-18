/**
 * 시연 데이터 시드. src/lib/demo/fixtures.ts를 DB에 isDemo=true로 넣는다.
 * - 운영 화면 코드는 fixtures를 읽지 않는다. 시연 데이터는 오직 이 시드를 통해 DB로만 들어간다.
 * - 시연 계정 비밀번호는 SINGIT_DEMO_PASSWORD(.env, 커밋 금지)에서 읽는다. 코드에 기본 비밀번호가 없다.
 * - 음원은 demo/media의 테스트 톤을 저장소에 복사한다(접근 검사가 있는 /api/media로만 재생).
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PrismaClient } from "../../src/generated/prisma/client";
import * as demo from "../../src/lib/demo/fixtures";
import { hashPassword } from "../../src/server/password";
import { REPORT_REASON_KEY } from "../../src/server/serialize";
import { newStorageKey, storage } from "../../src/server/storage";

export const DEMO_EMAIL_DOMAIN = "demo.singit.local";
export const DEMO_ADMIN = { id: "u-demo-admin", handle: "demoadmin", name: "운영자", bio: "SINGIT 시연 운영자 계정" };
export const demoEmail = (handle: string) => `${handle}@${DEMO_EMAIL_DOMAIN}`;

const reportStatus = (s: string) => (s === "taken-down" ? "taken_down" : s) as "received" | "reviewing" | "taken_down" | "dismissed";

export async function seedDemo(db: PrismaClient, opts: { password: string; mediaDir?: string; log?: (m: string) => void }) {
  const log = opts.log ?? (() => undefined);
  if (await db.user.findUnique({ where: { id: demo.users[0].id } })) {
    log("시연 데이터가 이미 있어 건너뜁니다.");
    return { skipped: true };
  }
  if (!opts.password || opts.password.length < 10) throw new Error("SINGIT_DEMO_PASSWORD(10자 이상)가 필요합니다.");
  const mediaDir = opts.mediaDir ?? path.resolve(process.cwd(), "demo/media");
  const passwordHash = await hashPassword(opts.password);

  for (const u of [...demo.users, DEMO_ADMIN]) {
    await db.user.create({
      data: {
        id: u.id, handle: u.handle, name: u.name, bio: u.bio, email: demoEmail(u.handle), passwordHash, isDemo: true,
        role: u.id === DEMO_ADMIN.id ? "ADMIN" : "USER",
      },
    });
  }

  const putMedia = async (file: string, ownerId: string, kind: "original" | "mr", createdAt: Date) => {
    const data = new Uint8Array(await readFile(path.join(mediaDir, file)));
    const key = newStorageKey(kind, "mp3");
    await storage().put(key, data);
    const m = await db.mediaFile.create({
      data: {
        ownerId, kind, storageKey: key, mime: "audio/mpeg", format: "mp3", sizeBytes: data.byteLength, durationMs: 14000,
        sha256: createHash("sha256").update(data).digest("hex"), originalName: file, isDemo: true, createdAt,
      },
    });
    return m.id;
  };

  for (const s of demo.songs) {
    const created = new Date(s.createdAt);
    const file = (u: string | null) => (u ? path.basename(u) : null);
    const audioId = s.audioUrl ? await putMedia(file(s.audioUrl)!, s.creatorId, "original", created) : null;
    const mrId = s.mrUrl ? await putMedia(file(s.mrUrl)!, s.creatorId, "mr", created) : null;
    await db.song.create({
      data: {
        id: s.id, number: s.number, title: s.title, creatorId: s.creatorId, genre: s.genre, voice: s.voice, bpm: s.bpm,
        lyricLine: s.lyricLine, lyrics: s.lyrics, coverPolicy: s.coverPolicy, rightsStatus: s.rightsStatus,
        moderationStatus: s.moderationStatus === "taken-down" ? "taken_down" : "active",
        origin: s.rights.origin, aiTool: s.rights.aiTool ?? null, aiPlan: s.rights.aiPlan ?? null,
        licenseNote: s.rights.licenseNote, coverTerms: s.rights.coverTerms, audioId, mrId,
        sha256: s.integrity.sha256, registeredAt: new Date(s.integrity.registeredAt), clock: "demo_fixture",
        // 확인된 시연 곡은 확인 시각(시연 기록)에 MR이 고정된 것으로 둔다(D-53)
        mrLockedAt: s.rightsStatus === "confirmed" ? new Date(s.rightsLog.find((l) => l.to === "confirmed")?.at ?? s.integrity.registeredAt) : null,
        isDemo: true, createdAt: created,
      },
    });
    for (const l of s.rightsLog) {
      await db.auditLog.create({
        data: {
          at: new Date(l.at), actorLabel: l.actor, actorRole: l.actor.startsWith("운영자") ? "admin" : "system",
          actorId: l.actor.startsWith("운영자") ? DEMO_ADMIN.id : null,
          action: l.to === "confirmed" ? "rights.confirm" : l.to === "rejected" ? "rights.reject" : "rights.submit",
          targetType: "song", targetId: s.id, fromState: l.from, toState: l.to, reason: l.reason, meta: { demo: true },
        },
      });
    }
  }
  // 다음 곡 번호는 시연 곡 다음부터
  await db.$executeRawUnsafe(`SELECT setval('"Song_number_seq"', (SELECT GREATEST(MAX(number), 1000) FROM "Song"))`);

  for (const ch of demo.challenges) {
    await db.challenge.create({
      data: {
        id: ch.id, songId: ch.songId, ownerId: ch.ownerId, title: ch.title, description: ch.description,
        rewardOffer: ch.rewardOffer, deadline: new Date(ch.deadline), status: ch.status,
        rewardConfirmedByParties: ch.rewardConfirmedByParties, isDemo: true,
        createdAt: new Date(Date.parse(ch.deadline) - 60 * 86400_000),
      },
    });
  }
  const selected = new Set(demo.challenges.flatMap((c) => c.selectedCoverIds));
  for (const c of demo.covers) {
    await db.cover.create({
      data: {
        id: c.id, songId: c.songId, singerId: c.singerId, url: c.url, videoKey: `demo:${c.id}`, platform: c.platform, status: c.status, note: c.note,
        challengeId: c.challengeId ?? null, selected: selected.has(c.id), isDemo: true, createdAt: new Date(c.createdAt),
        // 시연 커버에는 실제 동의 기록이 없다(동의 시각을 꾸며 넣지 않는다)
        consent: "legacy_unknown",
      },
    });
  }

  for (const n of demo.notices) {
    await db.notification.create({
      data: {
        id: n.id, userId: demo.DEMO_ME_ID, kind: n.kind, text: n.text, href: n.href,
        readAt: n.read ? new Date(n.createdAt) : null, isDemo: true, createdAt: new Date(n.createdAt),
      },
    });
  }

  for (const r of demo.reports) {
    await db.report.create({
      data: {
        id: r.id, targetType: r.target.type, songId: r.target.type === "song" ? r.target.id : null,
        coverId: r.target.type === "cover" ? r.target.id : null, reason: REPORT_REASON_KEY[r.reason], detail: r.detail,
        status: reportStatus(r.status), origin: r.origin, reporterId: r.origin === "user" ? "u-haru" : null,
        isDemo: true, createdAt: new Date(r.createdAt),
      },
    });
    for (const l of r.log) {
      const admin = l.actor.startsWith("운영자");
      await db.auditLog.create({
        data: {
          at: new Date(l.at), actorLabel: l.actor, actorRole: admin ? "admin" : l.actor === "시스템" ? "system" : "user",
          actorId: admin ? DEMO_ADMIN.id : null, action: "report.log", targetType: "report", targetId: r.id,
          reason: l.action, meta: { demo: true },
        },
      });
    }
  }
  // 제재 원인 구분(검수 P2-01): 내려가 있는데 게시중단·소명 중 신고가 없으면 운영자 직접 숨김으로 둔다(마이그레이션과 같은 규칙)
  await db.$executeRawUnsafe(`UPDATE "Song" s SET "adminHidden" = true WHERE s."moderationStatus" = 'taken-down'
    AND NOT EXISTS (SELECT 1 FROM "Report" r WHERE r."songId" = s.id AND r.status IN ('taken-down', 'appealed'))`);
  await db.$executeRawUnsafe(`UPDATE "Cover" c SET "adminRemoved" = true WHERE c.status = 'removed'
    AND NOT EXISTS (SELECT 1 FROM "Report" r WHERE r."coverId" = c.id AND r.status IN ('taken-down', 'appealed'))`);
  // s1012는 s1005와 다른 파일이지만, 시연용 동일 해시 경고 보고서(r2)에 맞춰 중복 표시를 둔다
  await db.song.update({ where: { id: "s1012" }, data: { duplicateOfId: "s1005" } });

  for (const p of demo.proofs.filter((x) => x.kind === "test-certificate")) {
    const song = demo.songs.find((s) => s.id === p.songId)!;
    await db.proofRecord.create({
      data: { id: p.id, songId: p.songId, requesterId: song.creatorId, isTest: true, sha256: p.sha256, registeredAt: new Date(p.registeredAt) },
    });
  }
  log(`시연 데이터 입력: 사용자 ${demo.users.length + 1}, 곡 ${demo.songs.length}, 커버 ${demo.covers.length}, 챌린지 ${demo.challenges.length}`);
  return { skipped: false };
}

/** 검사용 DB 초기화. DB 이름이 _test로 끝날 때만 동작한다(운영·개발 DB 보호). */
export async function resetTestDatabase(db: PrismaClient, databaseUrl: string) {
  const name = new URL(databaseUrl).pathname.replace(/^\//, "");
  if (!name.endsWith("_test")) throw new Error(`검사용 DB가 아닙니다: ${name}`);
  await db.$executeRawUnsafe(
    `TRUNCATE "AuditLog", "RateLimitBucket", "ProofRecord", "QueueItem", "Notification", "Report", "Cover", "Challenge", "Song", "MediaFile", "Session", "User" RESTART IDENTITY CASCADE`,
  );
  await db.$executeRawUnsafe(`ALTER SEQUENCE "Song_number_seq" RESTART WITH 1001`);
}
