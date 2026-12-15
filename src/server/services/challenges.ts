/** 챌린지: 만들기·수정·상태 전이·선정·당사자 확인 표시. 보상금 수납·예치·정산·지급에는 관여하지 않는다. */
import { z } from "zod";
import { applyChallengeEdit, kstDateToDeadline, transitionChallenge } from "@/lib/domain";
import type { Challenge as DbChallenge } from "@/generated/prisma/client";
import type { ChallengeStatus } from "@/lib/types";
import { writeAudit } from "../audit";
import { db } from "../db";
import { ApiError, badRequest, forbidden, notFound } from "../errors";
import { toChallenge, toCover } from "../serialize";
import type { SessionUser } from "../session";
import { canSeeSong, closeExpiredChallenges, notify, usersByIds } from "./common";

const clean = (max: number) => z.string().trim().max(max).refine((s) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s), "쓸 수 없는 문자가 있어요.");

export const createChallengeSchema = z.object({
  songId: z.string().min(1).max(40),
  title: clean(60).pipe(z.string().min(1, "챌린지 제목을 입력하세요.")),
  description: clean(2000).optional().default(""),
  rewardOffer: clean(200).optional().default(""),
  deadlineDate: z.string().max(10),
  publish: z.boolean().optional().default(false),
});

export const editChallengeSchema = z.object({
  title: z.string().max(60).optional(),
  description: z.string().max(2000).optional(),
  rewardOffer: z.string().max(200).optional(),
  deadlineDate: z.string().max(10).optional(),
});

export const transitionSchema = z.object({
  to: z.enum(["open", "closed", "selected", "cancelled"]),
  selectedCoverIds: z.array(z.string().max(40)).max(20).optional(),
  reason: clean(300).optional().default(""),
});

async function selectedIds(id: string) {
  return (await db().cover.findMany({ where: { challengeId: id, selected: true }, select: { id: true } })).map((c) => c.id);
}

export async function challengeDto(c: DbChallenge) {
  return toChallenge(c, await selectedIds(c.id));
}

async function loadOwned(viewer: SessionUser, id: string) {
  await closeExpiredChallenges();
  const c = await db().challenge.findUnique({ where: { id } });
  if (!c || (c.status === "draft" && c.ownerId !== viewer.id)) throw notFound("찾을 수 없는 챌린지예요.");
  if (c.ownerId !== viewer.id) throw forbidden("챌린지를 만든 창작자만 할 수 있어요.");
  return c;
}

export async function getChallengeBundle(id: string, viewer: SessionUser | null) {
  await closeExpiredChallenges();
  const c = await db().challenge.findUnique({ where: { id }, include: { song: true } });
  if (!c) throw notFound("찾을 수 없는 챌린지예요.");
  const isOwner = viewer?.id === c.ownerId;
  if (c.status === "draft" && !isOwner && viewer?.role !== "ADMIN") throw notFound("찾을 수 없는 챌린지예요.");
  if (!canSeeSong(c.song, viewer) && !isOwner) throw notFound("찾을 수 없는 챌린지예요.");
  const covers = await db().cover.findMany({ where: { songId: c.songId, status: { not: "removed" } }, orderBy: { createdAt: "asc" } });
  const users = await usersByIds([c.ownerId, c.song.creatorId, ...covers.map((x) => x.singerId)]);
  return { challenge: await challengeDto(c), covers: covers.map((c) => toCover(c)), users };
}

export async function createChallenge(viewer: SessionUser, input: z.infer<typeof createChallengeSchema>) {
  const song = await db().song.findUnique({ where: { id: input.songId } });
  if (!song || !canSeeSong(song, viewer)) throw notFound("찾을 수 없는 곡이에요.");
  if (song.creatorId !== viewer.id) throw forbidden("내가 등록한 곡으로만 챌린지를 만들 수 있어요.");
  if (!canSeeSong(song, null)) throw new ApiError(409, "SONG_NOT_PUBLIC", "공개된 곡으로만 챌린지를 만들 수 있어요. 권리 확인이 끝난 뒤 다시 시도해 주세요.");
  const d = kstDateToDeadline(input.deadlineDate);
  if (!d.ok) throw badRequest(d.error, { deadline: d.error });
  if (Date.parse(d.iso) <= Date.now()) throw badRequest("마감일은 오늘 이후여야 해요.", { deadline: "마감일은 오늘 이후여야 해요." });
  if (input.publish && song.coverPolicy !== "open") throw new ApiError(409, "COVER_CLOSED", "커버를 받지 않는 곡은 챌린지를 공개할 수 없어요.");
  const c = await db().$transaction(async (tx) => {
    const created = await tx.challenge.create({
      data: {
        songId: song.id, ownerId: viewer.id, title: input.title, description: input.description,
        rewardOffer: input.rewardOffer || null, deadline: new Date(d.iso), status: input.publish ? "open" : "draft",
      },
    });
    await writeAudit({ actor: viewer, action: "challenge.create", targetType: "challenge", targetId: created.id, toState: created.status }, tx);
    return created;
  });
  return challengeDto(c);
}

export async function editChallenge(viewer: SessionUser, id: string, input: z.infer<typeof editChallengeSchema>) {
  const c = await loadOwned(viewer, id);
  const dto = await challengeDto(c);
  const r = applyChallengeEdit(dto, input, viewer.id, Date.now());
  if (!r.ok) {
    const fields = r.errors as Record<string, string>;
    throw badRequest(Object.values(fields)[0] ?? "입력값을 확인해 주세요.", fields);
  }
  const n = r.next;
  const updated = await db().$transaction(async (tx) => {
    // 동시에 상태가 바뀌었으면 거부(낙관적 잠금: 읽은 상태 그대로일 때만 수정)
    const res = await tx.challenge.updateMany({
      where: { id, status: c.status, updatedAt: c.updatedAt },
      data: { title: n.title, description: n.description, rewardOffer: n.rewardOffer, deadline: new Date(n.deadline) },
    });
    if (res.count !== 1) throw new ApiError(409, "STALE", "그 사이 챌린지가 바뀌었어요. 새로고침한 뒤 다시 시도해 주세요.");
    await writeAudit({ actor: viewer, action: "challenge.edit", targetType: "challenge", targetId: id, reason: Object.keys(input).join(", ") }, tx);
    return tx.challenge.findUniqueOrThrow({ where: { id } });
  });
  return challengeDto(updated);
}

export async function transition(viewer: SessionUser, id: string, input: z.infer<typeof transitionSchema>) {
  const c = await loadOwned(viewer, id);
  const dto = await challengeDto(c);
  const validCoverIds =
    input.to === "selected"
      ? (await db().cover.findMany({ where: { challengeId: id, status: "valid" }, select: { id: true } })).map((x) => x.id)
      : [];
  if (input.to === "open") {
    const song = await db().song.findUniqueOrThrow({ where: { id: c.songId } });
    if (!canSeeSong(song, null)) throw new ApiError(409, "SONG_NOT_PUBLIC", "곡이 공개 상태가 아니라 챌린지를 열 수 없어요.");
    if (song.coverPolicy !== "open") throw new ApiError(409, "COVER_CLOSED", "커버를 받지 않는 곡은 챌린지를 공개할 수 없어요.");
  }
  const r = transitionChallenge(dto, input.to as ChallengeStatus, viewer.id, { selectedCoverIds: input.selectedCoverIds, validCoverIds, now: Date.now() });
  if (!r.ok) throw new ApiError(409, "INVALID_TRANSITION", r.error);
  const updated = await db().$transaction(async (tx) => {
    const res = await tx.challenge.updateMany({ where: { id, status: c.status }, data: { status: input.to } });
    if (res.count !== 1) throw new ApiError(409, "STALE", "그 사이 챌린지 상태가 바뀌었어요. 새로고침한 뒤 다시 시도해 주세요.");
    if (input.to === "selected") {
      const picked = r.next.selectedCoverIds;
      await tx.cover.updateMany({ where: { id: { in: picked }, challengeId: id }, data: { selected: true } });
      const winners = await tx.cover.findMany({ where: { id: { in: picked } }, select: { singerId: true } });
      for (const w of winners) await notify(tx, w.singerId, "challenge", `'${c.title}' 챌린지에 선정됐어요. 보상은 창작자와 직접 확인해 주세요.`, `/challenges/${id}`);
    }
    if (input.to === "cancelled") {
      const entrants = await tx.cover.findMany({ where: { challengeId: id, status: { not: "removed" } }, select: { singerId: true }, distinct: ["singerId"] });
      for (const e of entrants) await notify(tx, e.singerId, "challenge", `'${c.title}' 챌린지가 취소됐어요. 등록한 커버는 곡 커버로 그대로 남아요.`, `/challenges/${id}`);
    }
    await writeAudit({ actor: viewer, action: `challenge.${input.to}`, targetType: "challenge", targetId: id, fromState: c.status, toState: input.to, reason: input.reason, meta: input.to === "selected" ? { selectedCoverIds: r.next.selectedCoverIds } : undefined }, tx);
    return tx.challenge.findUniqueOrThrow({ where: { id } });
  });
  return challengeDto(updated);
}

/** 보상 당사자 자율 확인 표시(창작자가 표시). SINGIT은 지급 여부를 검증·보증하지 않는다. */
export async function setRewardConfirmed(viewer: SessionUser, id: string, value: boolean) {
  const c = await loadOwned(viewer, id);
  if (c.status !== "selected") throw new ApiError(409, "NOT_SELECTED", "선정을 마친 챌린지에서만 표시할 수 있어요.");
  const updated = await db().$transaction(async (tx) => {
    const u = await tx.challenge.update({ where: { id }, data: { rewardConfirmedByParties: value } });
    await writeAudit({ actor: viewer, action: "challenge.reward-confirm", targetType: "challenge", targetId: id, toState: String(value), reason: "당사자 자율 확인 표시(SINGIT 검증 아님)" }, tx);
    return u;
  });
  return challengeDto(updated);
}
