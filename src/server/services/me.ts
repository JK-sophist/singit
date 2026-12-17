/** 내 정보: 내 곡·커버·챌린지·알림·예약 목록·프로필·등록시점 증명(TEST) */
import { z } from "zod";
import { writeAudit } from "../audit";
import { db } from "../db";
import { ApiError, badRequest, notFound } from "../errors";
import { toChallenge, toCover, toNotice, toSong } from "../serialize";
import type { SessionUser } from "../session";
import { profileSchema, publicUser } from "../users";
import { closeExpiredChallenges, PUBLIC_SONG, usersByIds } from "./common";
import { reportsAboutMe } from "./reports";

export async function dashboard(viewer: SessionUser) {
  await closeExpiredChallenges();
  const [songs, covers, challenges, notifications, proofs] = await Promise.all([
    db().song.findMany({ where: { creatorId: viewer.id }, orderBy: { number: "desc" } }),
    db().cover.findMany({ where: { singerId: viewer.id }, orderBy: { createdAt: "desc" }, include: { song: true } }),
    db().challenge.findMany({ where: { ownerId: viewer.id }, orderBy: { createdAt: "desc" } }),
    db().notification.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    db().proofRecord.findMany({ where: { requesterId: viewer.id }, orderBy: { createdAt: "desc" } }),
  ]);
  const logs = await db().auditLog.findMany({ where: { targetType: "song", targetId: { in: songs.map((s) => s.id) }, action: { startsWith: "rights." } }, orderBy: { at: "asc" } });
  const sel = await db().cover.findMany({ where: { challengeId: { in: challenges.map((c) => c.id) }, selected: true }, select: { id: true, challengeId: true } });
  // 내 커버가 달린 곡 중 남의 곡은 공개 곡만 보여 준다
  const coverSongs = covers.filter((c) => c.song.creatorId !== viewer.id && c.song.rightsStatus === "confirmed" && c.song.moderationStatus === "active").map((c) => c.song);
  return {
    songs: [
      ...songs.map((s) => toSong(s, { rightsLogs: logs.filter((l) => l.targetId === s.id), privileged: true })),
      ...coverSongs.map((s) => toSong(s)),
    ],
    covers: covers.map((c) => toCover(c, { privileged: true })), // 내 커버: 동의 기록 포함
    challenges: challenges.map((c) => toChallenge(c, sel.filter((x) => x.challengeId === c.id).map((x) => x.id))),
    notices: notifications.map(toNotice),
    proofs: proofs.map((p) => ({ id: p.id, songId: p.songId, kind: "test-certificate" as const, sha256: p.sha256, registeredAt: p.registeredAt.toISOString(), note: "TEST 증명서 — 결제·외부 타임스탬프 미연동", createdAt: p.createdAt.toISOString() })),
    reports: await reportsAboutMe(viewer),
    users: await usersByIds([viewer.id, ...coverSongs.map((s) => s.creatorId)]),
  };
}

export async function notices(viewer: SessionUser) {
  const rows = await db().notification.findMany({ where: { userId: viewer.id }, orderBy: { createdAt: "desc" }, take: 50 });
  return rows.map(toNotice);
}

export const readSchema = z.object({ ids: z.array(z.string().max(40)).max(100).optional(), all: z.boolean().optional() });

export async function markRead(viewer: SessionUser, input: z.infer<typeof readSchema>) {
  await db().notification.updateMany({
    where: { userId: viewer.id, readAt: null, ...(input.all ? {} : { id: { in: input.ids ?? [] } }) },
    data: { readAt: new Date() },
  });
  return notices(viewer);
}

/* ---------- 예약 목록 ---------- */
export async function getQueue(viewer: SessionUser): Promise<string[]> {
  const rows = await db().queueItem.findMany({ where: { userId: viewer.id, song: PUBLIC_SONG }, orderBy: { position: "asc" }, select: { songId: true } });
  return rows.map((r) => r.songId);
}

export const queueSchema = z.object({
  songIds: z.array(z.string().min(1).max(40)).max(100),
  /** 화면이 저장하려는 계정. 지금 세션의 회원과 다르면 409(계정을 바꾸는 사이 출발한 이전 계정의 저장이 새 계정을 덮지 않게, Codex 검증 V-01) */
  ownerId: z.string().min(1).max(40).optional(),
});

/** 예약 목록 전체 교체(순서 포함). 공개 곡만 남긴다. */
export async function setQueue(viewer: SessionUser, songIds: string[]): Promise<string[]> {
  const unique = Array.from(new Set(songIds));
  const ok = new Set((await db().song.findMany({ where: { id: { in: unique }, ...PUBLIC_SONG }, select: { id: true } })).map((s) => s.id));
  const keep = unique.filter((id) => ok.has(id));
  await db().$transaction(async (tx) => {
    // 같은 회원의 저장이 겹치면(여러 탭·기기) 한 건씩 처리한다: 마지막에 처리한 목록이 섞이지 않고 그대로 남는다(D-43)
    await tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${viewer.id} FOR UPDATE`;
    await tx.queueItem.deleteMany({ where: { userId: viewer.id } });
    await tx.queueItem.createMany({ data: keep.map((songId, position) => ({ userId: viewer.id, songId, position })) });
  });
  return keep;
}

/* ---------- 프로필 ---------- */
export async function updateProfile(viewer: SessionUser, input: z.infer<typeof profileSchema>) {
  const u = await db().user.update({ where: { id: viewer.id }, data: { ...(input.name !== undefined ? { name: input.name } : {}), ...(input.bio !== undefined ? { bio: input.bio } : {}) } });
  return publicUser(u);
}

export async function publicProfile(handle: string) {
  if (!/^[a-z0-9_]{3,20}$/.test(handle)) throw notFound("찾을 수 없는 사용자예요.");
  const u = await db().user.findUnique({ where: { handle } });
  if (!u || u.status !== "ACTIVE") throw notFound("찾을 수 없는 사용자예요.");
  const [songs, covers] = await Promise.all([
    db().song.findMany({ where: { creatorId: u.id, ...PUBLIC_SONG }, orderBy: { number: "asc" } }),
    db().cover.findMany({ where: { singerId: u.id, status: { not: "removed" }, song: PUBLIC_SONG }, orderBy: { createdAt: "desc" }, include: { song: true } }),
  ]);
  const allSongs = [...songs, ...covers.map((c) => c.song).filter((s) => s.creatorId !== u.id)];
  const songCovers = await db().cover.findMany({ where: { songId: { in: songs.map((s) => s.id) }, status: { not: "removed" } } });
  return {
    user: publicUser(u),
    songs: Array.from(new Map(allSongs.map((s) => [s.id, toSong(s)])).values()),
    covers: [...covers.map((c) => toCover(c)), ...songCovers.filter((c) => c.singerId !== u.id).map((c) => toCover(c))],
    users: await usersByIds([u.id, ...allSongs.map((s) => s.creatorId), ...songCovers.map((c) => c.singerId)]),
  };
}

/* ---------- 등록시점 증명(TEST) ----------
 * 결제·외부 신뢰 타임스탬프는 승인 전까지 연동하지 않는다. 만들어지는 것은 항상 TEST 증명서다.
 * 저작권 소유권이나 최초 창작을 보증하지 않는다.
 */
export const proofSchema = z.object({ songId: z.string().min(1).max(40) });

export async function requestTestProof(viewer: SessionUser, songId: string) {
  const s = await db().song.findUnique({ where: { id: songId } });
  if (!s || s.creatorId !== viewer.id) throw notFound("내가 등록한 곡만 신청할 수 있어요.");
  if (s.moderationStatus === "taken_down") throw new ApiError(409, "TAKEN_DOWN", "게시중단된 곡은 신청할 수 없어요.");
  const existing = await db().proofRecord.findFirst({ where: { songId, requesterId: viewer.id } });
  if (existing) throw new ApiError(409, "EXISTS", "이미 TEST 증명서가 있어요.");
  const p = await db().$transaction(async (tx) => {
    const created = await tx.proofRecord.create({ data: { songId, requesterId: viewer.id, isTest: true, sha256: s.sha256, registeredAt: s.registeredAt } });
    await writeAudit({ actor: viewer, action: "proof.test", targetType: "song", targetId: songId, reason: "TEST 증명서 발급(결제·외부 타임스탬프 미연동)" }, tx);
    return created;
  });
  return { id: p.id, songId, kind: "test-certificate" as const, sha256: p.sha256, registeredAt: p.registeredAt.toISOString(), note: "TEST 증명서 — 결제·외부 타임스탬프 미연동", createdAt: p.createdAt.toISOString() };
}

export function assertId(id: string) {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw badRequest("잘못된 주소예요.");
}
