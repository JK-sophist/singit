/** 곡: 목록·검색·상세·등록·수정·권리 보완·MR 등록(권리 확인 전까지) */
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import type { FilterKey } from "@/lib/domain";
import { GENRES, type Challenge, type Cover, type Song, type User } from "@/lib/types";
import { verifyAudio } from "../audio-check";
import { readAudit, writeAudit } from "../audit";
import { db } from "../db";
import { ApiError, badRequest, forbidden, notFound } from "../errors";
import { log } from "../log";
import { toChallenge, toCover, toSong } from "../serialize";
import type { SessionUser } from "../session";
import { newStorageKey, storage } from "../storage";
import { canSeeSong, closeExpiredChallenges, PUBLIC_SONG, usersByIds } from "./common";
import { lockSong } from "./moderation";

export interface Bundle {
  songs: Song[];
  covers: Cover[];
  challenges: Challenge[];
  users: User[];
}

const VOICES = ["여성 목소리", "남성 목소리", "목소리 무관"] as const;
const text = (max: number, msg: string) =>
  z.string().trim().max(max, msg).refine((s) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s), "쓸 수 없는 문자가 있어요.");

async function rightsLogsFor(songIds: string[]) {
  if (songIds.length === 0) return [];
  return readAudit({ where: { targetType: "song", targetId: { in: songIds }, action: { startsWith: "rights." } }, orderBy: { at: "asc" } });
}

/** 곡별 제재 원인(운영자 숨김 + 게시중단·소명 중 신고 수). 소유자·운영자 화면용 */
export async function sanctionsFor(rows: { id: string; adminHidden: boolean }[]) {
  const ids = rows.map((r) => r.id);
  const counts = ids.length
    ? await db().report.groupBy({ by: ["songId"], where: { songId: { in: ids }, status: { in: ["taken_down", "appealed"] } }, _count: { _all: true } })
    : [];
  const m = new Map(counts.map((c) => [c.songId!, c._count._all]));
  return new Map(rows.map((r) => [r.id, { adminHidden: r.adminHidden, openTakedowns: m.get(r.id) ?? 0 }]));
}

async function selectedMap(challengeIds: string[]) {
  const rows = challengeIds.length
    ? await db().cover.findMany({ where: { challengeId: { in: challengeIds }, selected: true }, select: { id: true, challengeId: true } })
    : [];
  const m = new Map<string, string[]>();
  for (const r of rows) m.set(r.challengeId!, [...(m.get(r.challengeId!) ?? []), r.id]);
  return m;
}

/** 곡 목록에 딸린 커버·챌린지·사용자를 묶는다. privileged 곡은 권리 이력·중복 경고 포함 */
async function bundleFor(songRows: Prisma.SongGetPayload<object>[], viewer: SessionUser | null): Promise<Bundle> {
  const ids = songRows.map((s) => s.id);
  const privilegedIds = songRows.filter((s) => viewer && (viewer.role === "ADMIN" || viewer.id === s.creatorId)).map((s) => s.id);
  const [coverRows, chRows, logs, sanctions] = await Promise.all([
    db().cover.findMany({ where: { songId: { in: ids }, status: { not: "removed" } }, orderBy: { createdAt: "asc" } }),
    db().challenge.findMany({
      where: { songId: { in: ids }, OR: [{ status: { not: "draft" } }, ...(viewer ? [{ ownerId: viewer.id }] : [])] },
      orderBy: { createdAt: "asc" },
    }),
    rightsLogsFor(privilegedIds),
    sanctionsFor(songRows.filter((s) => privilegedIds.includes(s.id))),
  ]);
  const visibleCh = chRows.filter((c) => {
    const s = songRows.find((x) => x.id === c.songId)!;
    return canSeeSong(s, null) || viewer?.id === c.ownerId || viewer?.role === "ADMIN";
  });
  const sel = await selectedMap(visibleCh.map((c) => c.id));
  const priv = new Set(privilegedIds);
  const songs = songRows.map((s) =>
    toSong(s, priv.has(s.id) ? { rightsLogs: logs.filter((l) => l.targetId === s.id), privileged: true, sanctions: sanctions.get(s.id) } : {}),
  );
  // 가창자 본인·운영자에게만 동의 기록을 보여 준다
  const covers = coverRows.map((c) => toCover(c, { privileged: !!viewer && (viewer.role === "ADMIN" || viewer.id === c.singerId) }));
  const challenges = visibleCh.map((c) => toChallenge(c, sel.get(c.id) ?? []));
  const users = await usersByIds([...songRows.map((s) => s.creatorId), ...coverRows.map((c) => c.singerId), ...visibleCh.map((c) => c.ownerId)]);
  return { songs, covers, challenges, users };
}

/** 화면 첫 로딩용: 공개 곡 전체 + 내 곡(비공개 포함) */
export async function getCatalog(viewer: SessionUser | null): Promise<Bundle> {
  await closeExpiredChallenges();
  const rows = await db().song.findMany({
    where: viewer ? { OR: [PUBLIC_SONG, { creatorId: viewer.id }] } : PUBLIC_SONG,
    orderBy: { number: "asc" },
    take: 1000,
  });
  return bundleFor(rows, viewer);
}

export const searchSchema = z.object({
  q: z.string().trim().max(60, "검색어는 60자 이하로 써 주세요.").optional().default(""),
  genre: z.enum(GENRES as [string, ...string[]]).optional(),
  filter: z
    .string()
    .regex(/^(all|recruiting|waiting-first|genre:.{1,10})$/, "알 수 없는 필터예요.")
    .optional()
    .default("all"),
  /** 커버 상태(탐색 화면). filter=recruiting|waiting-first와 같은 정의, closed는 모집 마감 */
  status: z.enum(["recruiting", "waiting-first", "closed"], { message: "알 수 없는 커버 상태예요." }).optional(),
  number: z.coerce.number().int().min(1).max(99999).optional(),
  /** 다음 페이지: 직전 응답의 page.nextCursor(마지막 곡 번호). 결과는 곡 번호 오름차순 */
  cursor: z.coerce.number().int().min(0).max(99999).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(100),
});

/**
 * 커버 상태 정의(홈 필터 filterSongs·탐색·API 공통, src/lib/domain.ts coverState와 같은 규칙)
 *  - recruiting(커버 모집 중): coverPolicy open. 첫 커버 대기 곡도 포함
 *  - waiting-first(첫 커버 대기): coverPolicy open + 유효(valid) 커버 0개
 *  - closed(모집 마감): coverPolicy closed
 */
function coverStatusWhere(key: "recruiting" | "waiting-first" | "closed"): Prisma.SongWhereInput {
  if (key === "closed") return { coverPolicy: "closed" };
  if (key === "recruiting") return { coverPolicy: "open" };
  return { coverPolicy: "open", covers: { none: { status: "valid" } } };
}

/** 숫자 검색어를 곡 번호 앞자리 일치 범위로 바꾼다. "100" → 100, 1000~1009, 10000~10099 */
export function numberPrefixRanges(q: string): [number, number][] {
  if (!/^[1-9]\d{0,4}$/.test(q)) return [];
  const base = Number(q);
  const out: [number, number][] = [];
  for (let extra = 0; q.length + extra <= 5; extra++) {
    const m = 10 ** extra;
    out.push([base * m, (base + 1) * m - 1]);
  }
  return out;
}

/**
 * 공개 곡 검색(서버 필터). 제목·대표 가사·창작자 이름·장르·곡 번호로 찾는다.
 * 모든 조건(공개·검색어·장르·커버 상태)을 DB에서 먼저 적용한 뒤 곡 번호순으로 자르고, 다음 페이지 커서를 돌려준다(검수 P2-04).
 */
export async function searchSongs(params: z.infer<typeof searchSchema>): Promise<Bundle & { page: { nextCursor: number | null } }> {
  const and: Prisma.SongWhereInput[] = [PUBLIC_SONG];
  if (params.q) {
    const q = params.q;
    and.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { lyricLine: { contains: q, mode: "insensitive" } },
        { lyrics: { contains: q, mode: "insensitive" } },
        { genre: { contains: q, mode: "insensitive" } },
        { creator: { name: { contains: q, mode: "insensitive" } } },
        ...numberPrefixRanges(q).map(([gte, lte]) => ({ number: { gte, lte } })),
      ],
    });
  }
  if (params.genre) and.push({ genre: params.genre });
  if (params.number) and.push({ number: params.number });
  const f = params.filter as FilterKey;
  if (f === "recruiting" || f === "waiting-first") and.push(coverStatusWhere(f));
  else if (f.startsWith("genre:")) and.push({ genre: f.slice("genre:".length) });
  if (params.status) and.push(coverStatusWhere(params.status));
  if (params.cursor !== undefined) and.push({ number: { gt: params.cursor } });
  const rows = await db().song.findMany({ where: { AND: and }, orderBy: { number: "asc" }, take: params.limit + 1 });
  const hasMore = rows.length > params.limit;
  const pageRows = hasMore ? rows.slice(0, params.limit) : rows;
  const b = await bundleFor(pageRows, null);
  return { ...b, page: { nextCursor: hasMore ? pageRows[pageRows.length - 1].number : null } };
}

export async function getSongBundle(id: string, viewer: SessionUser | null): Promise<Bundle> {
  await closeExpiredChallenges();
  const s = await db().song.findUnique({ where: { id } });
  if (!s || !canSeeSong(s, viewer)) throw notFound("찾을 수 없는 곡이에요.");
  return bundleFor([s], viewer);
}

/* ---------- 등록 ---------- */
export const songFieldsSchema = z
  .object({
    title: text(60, "제목은 60자 이하로 써 주세요.").pipe(z.string().min(1, "곡 제목을 입력하세요.")),
    genre: z.enum(GENRES as [string, ...string[]], { message: "장르를 고르세요." }),
    voice: z.enum(VOICES, { message: "어울리는 목소리를 고르세요." }).default("목소리 무관"),
    bpm: z
      .union([z.literal(""), z.coerce.number().int("빠르기는 30~250 사이 숫자로 입력하세요.").min(30, "빠르기는 30~250 사이 숫자로 입력하세요.").max(250, "빠르기는 30~250 사이 숫자로 입력하세요.")])
      .optional()
      .transform((v) => (typeof v === "number" ? v : 0)),
    lyrics: text(5000, "가사는 5000자 이하로 써 주세요.").pipe(z.string().min(1, "가사를 입력하세요. 가창자가 따라 부를 수 있어야 해요.")),
    lyricLine: text(60, "대표 가사는 60자 이하로 써 주세요.").optional().default(""),
    origin: z.enum(["ai", "original", "licensed"], { message: "곡 유형을 고르세요." }),
    aiTool: text(60, "AI 도구 이름은 60자 이하로 써 주세요.").optional().default(""),
    aiPlan: text(80, "플랜은 80자 이하로 써 주세요.").optional().default(""),
    licenseNote: text(1000, "권리 메모는 1000자 이하로 써 주세요.").optional().default(""),
    coverOpen: z.enum(["true", "false"]).default("true"),
    rightsAgree: z.literal("true", { message: "권리 확인에 동의해야 등록할 수 있어요." }),
  })
  .superRefine((v, ctx) => {
    if (v.origin === "ai" && !v.aiTool) ctx.addIssue({ code: "custom", path: ["aiTool"], message: "사용한 AI 도구 이름을 입력하세요." });
    if (v.origin === "ai" && !v.aiPlan) ctx.addIssue({ code: "custom", path: ["aiPlan"], message: "생성 당시 플랜을 입력하세요. 상업적 이용 가능 여부 확인에 필요해요." });
    if (v.origin === "licensed" && !v.licenseNote) ctx.addIssue({ code: "custom", path: ["licenseNote"], message: "이용허락 내용을 적어 주세요." });
  });

export interface UploadedFile {
  name: string;
  type: string;
  data: Uint8Array;
}

const sha256 = (d: Uint8Array) => createHash("sha256").update(d).digest("hex");

async function storeAudio(ownerId: string, kind: "original" | "mr", f: UploadedFile, tx: Prisma.TransactionClient, keys: string[]) {
  const info = await verifyAudio(f.name, f.type, f.data);
  const key = newStorageKey(kind, info.kind);
  await storage().put(key, f.data);
  keys.push(key);
  const display = f.name.split(/[\\/]/).pop()!.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "").slice(0, 120) || "audio";
  return tx.mediaFile.create({
    data: { ownerId, kind, storageKey: key, mime: info.mime, format: info.kind, sizeBytes: f.data.byteLength, durationMs: info.durationMs, sha256: sha256(f.data), originalName: display },
  });
}

/** 원곡과 MR 모두 필수(D-53). MR은 권리 확인 전까지만 바꿀 수 있다(setMr) */
export async function createSong(viewer: SessionUser, fields: z.infer<typeof songFieldsSchema>, audio: UploadedFile, mr: UploadedFile) {
  // 파일 검증은 트랜잭션 밖에서 먼저(ffprobe 시간 동안 DB 연결을 잡지 않도록)
  await verifyAudio(audio.name, audio.type, audio.data);
  await verifyAudio(mr.name, mr.type, mr.data);
  const hash = sha256(audio.data);
  const dup = await db().song.findFirst({ where: { sha256: hash }, orderBy: { registeredAt: "asc" }, select: { id: true } });
  const keys: string[] = [];
  try {
    const song = await db().$transaction(async (tx) => {
      const a = await storeAudio(viewer.id, "original", audio, tx, keys);
      const m = await storeAudio(viewer.id, "mr", mr, tx, keys);
      const lyricLine = fields.lyricLine || fields.lyrics.split("\n")[0].slice(0, 60);
      const s = await tx.song.create({
        data: {
          title: fields.title, creatorId: viewer.id, genre: fields.genre, voice: fields.voice, bpm: fields.bpm,
          lyricLine, lyrics: fields.lyrics, coverPolicy: fields.coverOpen === "true" ? "open" : "closed",
          origin: fields.origin, aiTool: fields.origin === "ai" ? fields.aiTool : null, aiPlan: fields.origin === "ai" ? fields.aiPlan : null,
          licenseNote: fields.licenseNote || "등록자 진술",
          coverTerms: fields.coverOpen === "true" ? "SNS 커버 게시 허용. 원곡 크레딧 표기 필수." : "커버 받지 않음",
          audioId: a.id, mrId: m.id, sha256: hash, clock: "server", duplicateOfId: dup?.id ?? null,
        },
      });
      await writeAudit({ actor: viewer, action: "rights.submit", targetType: "song", targetId: s.id, fromState: null, toState: "pending", reason: "등록 접수, 권리 확인 대기" }, tx);
      if (dup) {
        // 동일 해시: 등록은 받되 운영자 검토 대기열(시스템 보고)로 보낸다. 권리 판정이 아니다.
        const r = await tx.report.create({
          data: { targetType: "song", songId: s.id, reason: "rights", origin: "system", detail: "내부 동일 해시 경고 — 같은 파일이 먼저 등록돼 있음 (권리 판정 아님)" },
        });
        await writeAudit({ actor: null, action: "report.create", targetType: "report", targetId: r.id, toState: "received", reason: "동일 해시 중복 경고 생성 (권리 판정 아님)", meta: { songId: s.id, firstSongId: dup.id } }, tx);
      }
      return s;
    });
    log.info("song.created", { songId: song.id, number: song.number, userId: viewer.id, duplicate: !!dup });
    return toSong(song, { rightsLogs: await rightsLogsFor([song.id]), privileged: true });
  } catch (e) {
    for (const k of keys) await storage().remove(k);
    throw e;
  }
}

export async function duplicateCheck(hash: string): Promise<{ duplicate: boolean; title: string | null }> {
  const s = await db().song.findFirst({ where: { sha256: hash }, orderBy: { registeredAt: "asc" } });
  if (!s) return { duplicate: false, title: null };
  // 비공개 곡은 제목을 알려 주지 않는다
  return { duplicate: true, title: s.rightsStatus === "confirmed" && s.moderationStatus === "active" ? s.title : null };
}

async function ownSong(viewer: SessionUser, id: string) {
  const s = await db().song.findUnique({ where: { id } });
  if (!s) throw notFound("찾을 수 없는 곡이에요.");
  if (s.creatorId !== viewer.id) {
    // 남의 곡은 존재 여부도 알리지 않는다(공개 곡이면 403)
    if (canSeeSong(s, null)) throw forbidden("내가 등록한 곡만 고칠 수 있어요.");
    throw notFound("찾을 수 없는 곡이에요.");
  }
  return s;
}

export async function getOwnSong(viewer: SessionUser, id: string): Promise<Bundle> {
  const s = await ownSong(viewer, id);
  return bundleFor([s], viewer);
}

export const songPatchSchema = z.object({
  coverPolicy: z.enum(["open", "closed"]).optional(),
  lyrics: text(5000, "가사는 5000자 이하로 써 주세요.").pipe(z.string().min(1, "가사를 입력하세요.")).optional(),
  lyricLine: text(60, "대표 가사는 60자 이하로 써 주세요.").optional(),
});

export async function updateSong(viewer: SessionUser, id: string, patch: z.infer<typeof songPatchSchema>) {
  const s = await ownSong(viewer, id);
  if (s.moderationStatus === "taken_down") throw new ApiError(409, "TAKEN_DOWN", "게시중단된 곡은 고칠 수 없어요. 소명은 신고 처리 화면에서 할 수 있어요.");
  const updated = await db().$transaction(async (tx) => {
    const u = await tx.song.update({ where: { id }, data: patch });
    await writeAudit({ actor: viewer, action: "song.update", targetType: "song", targetId: id, reason: Object.keys(patch).join(", ") }, tx);
    return u;
  });
  return toSong(updated, { rightsLogs: await rightsLogsFor([id]), privileged: true });
}

export const rightsResubmitSchema = z
  .object({
    origin: z.enum(["ai", "original", "licensed"]),
    aiTool: text(60, "AI 도구 이름은 60자 이하로 써 주세요.").optional().default(""),
    aiPlan: text(80, "플랜은 80자 이하로 써 주세요.").optional().default(""),
    licenseNote: text(1000, "권리 메모는 1000자 이하로 써 주세요.").pipe(z.string().min(1, "보완 내용을 적어 주세요.")),
    coverTerms: text(200, "커버 조건은 200자 이하로 써 주세요.").optional(),
    reason: text(300, "보완 설명은 300자 이하로 써 주세요.").optional().default("권리 정보 보완 제출"),
  })
  .superRefine((v, ctx) => {
    if (v.origin === "ai" && !v.aiTool) ctx.addIssue({ code: "custom", path: ["aiTool"], message: "사용한 AI 도구 이름을 입력하세요." });
    if (v.origin === "ai" && !v.aiPlan) ctx.addIssue({ code: "custom", path: ["aiPlan"], message: "생성 당시 플랜을 입력하세요." });
  });

export async function resubmitRights(viewer: SessionUser, id: string, input: z.infer<typeof rightsResubmitSchema>) {
  const s = await ownSong(viewer, id);
  if (s.rightsStatus === "confirmed") throw new ApiError(409, "ALREADY_CONFIRMED", "이미 권리 확인이 끝난 곡이에요.");
  const updated = await db().$transaction(async (tx) => {
    const u = await tx.song.update({
      where: { id },
      data: {
        rightsStatus: "pending", origin: input.origin, aiTool: input.origin === "ai" ? input.aiTool : null,
        aiPlan: input.origin === "ai" ? input.aiPlan : null, licenseNote: input.licenseNote, ...(input.coverTerms ? { coverTerms: input.coverTerms } : {}),
      },
    });
    await writeAudit({ actor: viewer, action: "rights.resubmit", targetType: "song", targetId: id, fromState: s.rightsStatus, toState: "pending", reason: input.reason }, tx);
    return u;
  });
  return toSong(updated, { rightsLogs: await rightsLogsFor([id]), privileged: true });
}

/**
 * MR 등록·교체(D-53). 한 번이라도 권리 확인된 곡(mrLockedAt)은 MR이 영구 고정된다: 이후 보완 요청·게시중단·복구 상태에서도 바꿀 수 없다.
 * 예외: 고정됐지만 MR이 없는 곡(MR 필수 도입 전 데이터, 지금은 확인 상태가 아님)은 처음 등록만 된다. 다시 공개하려면 운영자가 그 MR을 듣고 확인해야 한다.
 * 게시중단된 곡은 바꿀 수 없다. 확인 전에 바꾼 이전 MR 파일은 지우지 않고(공개된 적 없음), 감사 로그에 이전·새 파일 ID를 남긴다.
 */
export async function setMr(viewer: SessionUser, id: string, file: UploadedFile) {
  assertMrChangeable(await ownSong(viewer, id));
  await verifyAudio(file.name, file.type, file.data);
  const keys: string[] = [];
  try {
    const updated = await db().$transaction(async (tx) => {
      // 운영자 확인(reviewRights)도 같은 곡 행을 잠근다: 둘은 한 줄로 서고, 늦은 쪽이 앞선 결과를 보고 다시 검사한다
      await lockSong(tx, id);
      const cur = await tx.song.findUniqueOrThrow({ where: { id } });
      assertMrChangeable(cur);
      const m = await storeAudio(viewer.id, "mr", file, tx, keys);
      const u = await tx.song.update({ where: { id }, data: { mrId: m.id } });
      await writeAudit(
        { actor: viewer, action: "song.mr", targetType: "song", targetId: id, reason: cur.mrId ? "MR 교체" : "MR 등록", meta: { fromMediaId: cur.mrId, toMediaId: m.id } },
        tx,
      );
      return u;
    });
    return toSong(updated, { rightsLogs: await rightsLogsFor([id]), privileged: true });
  } catch (e) {
    for (const k of keys) await storage().remove(k);
    throw e;
  }
}

/** MR을 바꿀 수 있는가(D-53). 권리 상태가 아니라 영구 고정 여부(mrLockedAt)로 판단한다 */
export function mrChangeable(s: { mrLockedAt: Date | null; mrId: string | null; rightsStatus: string }): boolean {
  if (!s.mrLockedAt) return s.rightsStatus !== "confirmed";
  return s.mrId === null && s.rightsStatus !== "confirmed";
}

function assertMrChangeable(s: { rightsStatus: string; moderationStatus: string; mrLockedAt: Date | null; mrId: string | null }) {
  if (s.moderationStatus === "taken_down") throw new ApiError(409, "TAKEN_DOWN", "게시중단된 곡은 MR을 바꿀 수 없어요.");
  if (!mrChangeable(s)) {
    throw new ApiError(409, "MR_LOCKED", "권리 확인을 받은 곡은 MR을 바꿀 수 없어요. 다른 MR이 필요하면 새 곡으로 등록해 주세요.", { mr: "권리 확인을 받은 곡은 MR을 바꿀 수 없어요." });
  }
}

export function assertSha256(v: string) {
  if (!/^[0-9a-f]{64}$/.test(v)) throw badRequest("해시 형식이 올바르지 않아요.");
}
