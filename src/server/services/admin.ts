/** 운영자 기능: 통계·회원·곡(권리 확인·게시 관리)·챌린지·커버·신고·감사 로그 */
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { readAudit, writeAudit } from "../audit";
import { db } from "../db";
import { ApiError, badRequest, notFound } from "../errors";
import { toChallenge, toCover, toSong } from "../serialize";
import type { SessionUser } from "../session";
import { closeExpiredChallenges, notify, usersByIds } from "./common";
import { lockCover, lockSong, recomputeCover, recomputeSong } from "./moderation";
import { reportDtos } from "./reports";
import { sanctionsFor } from "./songs";

const clean = (max: number) => z.string().trim().max(max).refine((s) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s), "쓸 수 없는 문자가 있어요.");
const reasonRequired = clean(300).pipe(z.string().min(2, "처리 사유를 적어 주세요. 기록에 남아요."));

export async function overview() {
  await closeExpiredChallenges();
  const since = new Date(Date.now() - 7 * 86400_000);
  const [users, suspended, withdrawn, songsBy, newSongs, covers, coversBy, challengesBy, reportsBy] = await Promise.all([
    db().user.count({ where: { status: { not: "WITHDRAWN" } } }),
    db().user.count({ where: { status: "SUSPENDED" } }),
    db().user.count({ where: { status: "WITHDRAWN" } }),
    db().song.groupBy({ by: ["rightsStatus", "moderationStatus"], _count: { _all: true } }),
    db().song.count({ where: { createdAt: { gte: since } } }),
    db().cover.count(),
    db().cover.groupBy({ by: ["status"], _count: { _all: true } }),
    db().challenge.groupBy({ by: ["status"], _count: { _all: true } }),
    db().report.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  const sum = (rows: { _count: { _all: number } }[]) => rows.reduce((a, r) => a + r._count._all, 0);
  return {
    users: { total: users, suspended, withdrawn },
    songs: {
      total: sum(songsBy),
      public: sum(songsBy.filter((r) => r.rightsStatus === "confirmed" && r.moderationStatus === "active")),
      pending: sum(songsBy.filter((r) => r.rightsStatus === "pending")),
      rejected: sum(songsBy.filter((r) => r.rightsStatus === "rejected")),
      takenDown: sum(songsBy.filter((r) => r.moderationStatus === "taken_down")),
      last7days: newSongs,
    },
    covers: { total: covers, byStatus: Object.fromEntries(coversBy.map((r) => [r.status, r._count._all])) },
    challenges: Object.fromEntries(challengesBy.map((r) => [r.status, r._count._all])),
    reports: Object.fromEntries(reportsBy.map((r) => [r.status === "taken_down" ? "taken-down" : r.status, r._count._all])),
  };
}

/* ---------- 회원 ---------- */
export const userListSchema = z.object({ q: z.string().trim().max(60).optional().default(""), cursor: z.string().max(40).optional() });

export async function listUsers(params: z.infer<typeof userListSchema>) {
  const where: Prisma.UserWhereInput = params.q
    ? { OR: [{ handle: { contains: params.q.toLowerCase() } }, { name: { contains: params.q, mode: "insensitive" } }, { email: { contains: params.q.toLowerCase() } }] }
    : {};
  const rows = await db().user.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 51,
    ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    include: { _count: { select: { songs: true, covers: true } } },
  });
  const page = rows.slice(0, 50);
  return {
    users: page.map((u) => ({
      id: u.id, handle: u.handle, name: u.name, email: u.email, role: u.role, status: u.status, isDemo: u.isDemo,
      createdAt: u.createdAt.toISOString(), songs: u._count.songs, covers: u._count.covers,
    })),
    nextCursor: rows.length > 50 ? page[page.length - 1].id : null,
  };
}

export const userActionSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED"]).optional(),
  role: z.enum(["USER", "ADMIN"]).optional(),
  reason: reasonRequired,
});

export async function updateUser(admin: SessionUser, id: string, input: z.infer<typeof userActionSchema>) {
  if (!input.status && !input.role) throw badRequest("바꿀 내용을 고르세요.");
  if (id === admin.id) throw new ApiError(409, "SELF", "내 계정의 권한·상태는 여기서 바꿀 수 없어요.");
  const u = await db().user.findUnique({ where: { id } });
  if (!u) throw notFound("찾을 수 없는 회원이에요.");
  if (u.status === "WITHDRAWN") throw new ApiError(409, "WITHDRAWN", "탈퇴한 회원은 바꿀 수 없어요.");
  const updated = await db().$transaction(async (tx) => {
    const res = await tx.user.updateMany({ where: { id, status: u.status }, data: { ...(input.status ? { status: input.status } : {}), ...(input.role ? { role: input.role } : {}) } });
    if (res.count !== 1) throw new ApiError(409, "STALE", "그 사이 회원 상태가 바뀌었어요. 새로고침해 주세요.");
    const next = await tx.user.findUniqueOrThrow({ where: { id } });
    if (input.status === "SUSPENDED" || (input.role && input.role !== u.role)) await tx.session.deleteMany({ where: { userId: id } });
    if (input.status && input.status !== u.status) {
      await writeAudit({ actor: admin, action: "user.status", targetType: "user", targetId: id, fromState: u.status, toState: input.status, reason: input.reason }, tx);
    }
    if (input.role && input.role !== u.role) {
      await writeAudit({ actor: admin, action: "user.role", targetType: "user", targetId: id, fromState: u.role, toState: input.role, reason: input.reason }, tx);
    }
    return next;
  });
  return { id: updated.id, role: updated.role, status: updated.status };
}

/* ---------- 곡 ---------- */
export const songListSchema = z.object({
  rights: z.enum(["pending", "confirmed", "rejected"]).optional(),
  moderation: z.enum(["active", "taken-down"]).optional(),
  q: z.string().trim().max(60).optional().default(""),
});

export async function listSongs(params: z.infer<typeof songListSchema>) {
  const where: Prisma.SongWhereInput = {
    ...(params.rights ? { rightsStatus: params.rights } : {}),
    ...(params.moderation ? { moderationStatus: params.moderation === "taken-down" ? "taken_down" : "active" } : {}),
    ...(params.q ? { OR: [{ title: { contains: params.q, mode: "insensitive" } }, ...( /^\d+$/.test(params.q) ? [{ number: Number(params.q) }] : [])] } : {}),
  };
  const rows = await db().song.findMany({ where, orderBy: { number: "desc" }, take: 200 });
  const [logs, sanctions] = await Promise.all([
    readAudit({ where: { targetType: "song", targetId: { in: rows.map((r) => r.id) }, action: { startsWith: "rights." } }, orderBy: { at: "asc" } }),
    sanctionsFor(rows),
  ]);
  return {
    songs: rows.map((s) => toSong(s, { rightsLogs: logs.filter((l) => l.targetId === s.id), privileged: true, sanctions: sanctions.get(s.id) })),
    users: await usersByIds(rows.map((s) => s.creatorId)),
  };
}

export const rightsReviewSchema = z
  .object({
    to: z.enum(["confirmed", "rejected"]),
    reason: clean(300).optional().default(""),
    /** 운영자가 들어 본 MR의 파일 ID(곡 응답 mrUrl의 마지막 부분). 확인(confirmed)에는 필수이고 지금 MR과 같아야 한다(D-53) */
    mrId: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/, "MR 식별자 형식이 올바르지 않아요.").optional(),
  })
  .superRefine((v, ctx) => {
    if (v.to === "confirmed" && !v.mrId) ctx.addIssue({ code: "custom", path: ["mrId"], message: "확인하려면 들어 본 MR을 함께 보내야 해요. 새로고침한 뒤 MR을 듣고 다시 확인해 주세요." });
  });

export async function reviewRights(admin: SessionUser, id: string, input: z.infer<typeof rightsReviewSchema>) {
  const s = await db().song.findUnique({ where: { id }, include: { creator: { select: { status: true } } } });
  if (!s) throw notFound("찾을 수 없는 곡이에요.");
  if (s.creator.status === "WITHDRAWN") throw new ApiError(409, "WITHDRAWN", "창작자가 탈퇴한 곡이라 권리 처리를 할 수 없어요.");
  if (input.to === "rejected" && input.reason.length < 2) throw badRequest("보완 요청 사유를 적어 주세요. 창작자에게 그대로 보여요.", { reason: "보완 요청 사유를 적어 주세요. 창작자에게 그대로 보여요." });
  if (s.rightsStatus === input.to) throw new ApiError(409, "NO_CHANGE", "이미 같은 상태예요.");
  const reason = input.reason || "권리 진술 확인, 공개";
  const updated = await db().$transaction(async (tx) => {
    // 창작자의 MR 교체(setMr)와 한 줄로 세운다. 잠근 뒤 다시 읽은 값으로 판단한다
    await lockSong(tx, id);
    const cur = await tx.song.findUniqueOrThrow({ where: { id } });
    if (cur.rightsStatus !== s.rightsStatus) throw new ApiError(409, "STALE", "그 사이 상태가 바뀌었어요. 새로고침해 주세요.");
    let mrLockedAt = cur.mrLockedAt;
    if (input.to === "confirmed") {
      // 확인은 원곡과 '운영자가 들어 본 그 MR'에 대한 것이다(D-53). 확인하면 MR이 영구 고정된다
      if (!cur.mrId) throw new ApiError(409, "MR_REQUIRED", "MR이 없는 곡은 확인할 수 없어요. 창작자에게 MR 등록을 요청해 주세요(보완 요청).");
      if (input.mrId !== cur.mrId) throw new ApiError(409, "MR_CHANGED", "그 사이 창작자가 MR을 바꿨어요. 새 MR을 들어 보고 다시 확인해 주세요.", { mrId: "들어 본 MR이 지금 MR과 달라요." });
      mrLockedAt ??= new Date();
    }
    await tx.song.update({ where: { id }, data: { rightsStatus: input.to, mrLockedAt } });
    await writeAudit(
      {
        actor: admin, action: input.to === "confirmed" ? "rights.confirm" : "rights.reject", targetType: "song", targetId: id, fromState: s.rightsStatus, toState: input.to, reason,
        ...(input.to === "confirmed" ? { meta: { mrId: cur.mrId, mrLocked: true } } : {}),
      },
      tx,
    );
    await notify(
      tx, s.creatorId, "rights",
      input.to === "confirmed" ? `'${s.title}' 권리 확인이 끝나 공개됐어요.` : `'${s.title}' 권리 정보 보완을 요청받았어요: ${reason}`,
      `/my/songs/${s.id}`,
    );
    return tx.song.findUniqueOrThrow({ where: { id } });
  });
  const logs = await readAudit({ where: { targetType: "song", targetId: id, action: { startsWith: "rights." } }, orderBy: { at: "asc" } });
  return toSong(updated, { rightsLogs: logs, privileged: true });
}

export const moderationSchema = z.object({ to: z.enum(["active", "taken-down"]), reason: reasonRequired });

/**
 * 신고와 별개로 운영자가 직접 곡을 숨기거나 숨김을 푼다(adminHidden). 최종 게시 상태는 남은 신고 제재까지 합쳐 다시 계산한다.
 * 숨김을 풀어도 게시중단·소명 중인 신고가 남아 있으면 공개되지 않는다(검수 P2-01).
 */
export async function moderateSong(admin: SessionUser, id: string, input: z.infer<typeof moderationSchema>) {
  const exists = await db().song.findUnique({ where: { id }, select: { id: true } });
  if (!exists) throw notFound("찾을 수 없는 곡이에요.");
  const hide = input.to === "taken-down";
  const { updated, result } = await db().$transaction(async (tx) => {
    await lockSong(tx, id);
    const s = await tx.song.findUniqueOrThrow({ where: { id } });
    if (s.adminHidden === hide) {
      throw new ApiError(
        409,
        "NO_CHANGE",
        hide ? "이미 운영자가 숨긴 곡이에요." : "운영자가 직접 숨긴 곡이 아니에요. 신고로 내려간 경우 신고 처리에서 해소해야 해요.",
      );
    }
    await tx.song.update({ where: { id }, data: { adminHidden: hide } });
    await writeAudit({ actor: admin, action: hide ? "song.admin-hide" : "song.admin-unhide", targetType: "song", targetId: id, reason: input.reason }, tx);
    const result = await recomputeSong(tx, admin, id, input.reason, { adminAction: hide ? "hide" : "unhide" });
    await notify(
      tx,
      s.creatorId,
      "report",
      hide
        ? `'${s.title}'이(가) 운영 정책에 따라 게시중단됐어요: ${input.reason}`
        : result.isPublic
          ? `'${s.title}'이(가) 다시 공개됐어요.`
          : `'${s.title}'의 운영자 숨김이 풀렸어요. 다만 ${result.blockers.join(", ")} 때문에 아직 공개되지 않아요.`,
      `/my/songs/${s.id}`,
    );
    return { updated: await tx.song.findUniqueOrThrow({ where: { id } }), result };
  });
  return { ...toSong(updated, { privileged: true, sanctions: { adminHidden: updated.adminHidden, openTakedowns: result.openTakedowns } }), moderation: { isPublic: result.isPublic, blockers: result.blockers } };
}

/* ---------- 커버 ---------- */
export async function listCovers(status?: "valid" | "reported" | "removed") {
  const rows = await db().cover.findMany({ where: status ? { status } : {}, orderBy: { createdAt: "desc" }, take: 200, include: { song: { select: { id: true, title: true, number: true } } } });
  return {
    covers: rows.map((c) => ({ ...toCover(c, { privileged: true }), song: c.song })),
    users: await usersByIds(rows.map((c) => c.singerId)),
  };
}

export const coverModerationSchema = z.object({ to: z.enum(["valid", "removed"]), reason: reasonRequired });

/** 운영자 직접 내림/내림 해제(adminRemoved). 최종 상태는 남은 신고까지 합쳐 다시 계산한다 */
export async function moderateCover(admin: SessionUser, id: string, input: z.infer<typeof coverModerationSchema>) {
  const exists = await db().cover.findUnique({ where: { id }, select: { id: true } });
  if (!exists) throw notFound("찾을 수 없는 커버예요.");
  const remove = input.to === "removed";
  const { updated, result } = await db().$transaction(async (tx) => {
    await lockCover(tx, id);
    const c = await tx.cover.findUniqueOrThrow({ where: { id } });
    if (c.adminRemoved === remove) {
      throw new ApiError(409, "NO_CHANGE", remove ? "이미 운영자가 내린 커버예요." : "운영자가 직접 내린 커버가 아니에요. 신고로 내려간 경우 신고 처리에서 해소해야 해요.");
    }
    await tx.cover.update({ where: { id }, data: { adminRemoved: remove } });
    await writeAudit({ actor: admin, action: remove ? "cover.admin-remove" : "cover.admin-restore", targetType: "cover", targetId: id, reason: input.reason }, tx);
    const result = await recomputeCover(tx, admin, id, input.reason, { adminAction: remove ? "remove" : "restore" });
    return { updated: await tx.cover.findUniqueOrThrow({ where: { id } }), result };
  });
  return { ...toCover(updated, { privileged: true }), moderation: { isPublic: result.isPublic, blockers: result.blockers } };
}

/* ---------- 챌린지 ---------- */
export async function listChallenges() {
  await closeExpiredChallenges();
  const rows = await db().challenge.findMany({ orderBy: { createdAt: "desc" }, take: 200, include: { song: { select: { id: true, title: true, number: true } } } });
  const sel = await db().cover.findMany({ where: { challengeId: { in: rows.map((r) => r.id) }, selected: true }, select: { id: true, challengeId: true } });
  return {
    challenges: rows.map((c) => ({ ...toChallenge(c, sel.filter((x) => x.challengeId === c.id).map((x) => x.id)), song: c.song })),
    users: await usersByIds(rows.map((c) => c.ownerId)),
  };
}

export const cancelChallengeSchema = z.object({ reason: reasonRequired });

/** 운영 정책 위반 챌린지 강제 취소(보상 관련 분쟁은 당사자 간 해결, SINGIT은 지급에 관여하지 않음) */
export async function cancelChallenge(admin: SessionUser, id: string, input: z.infer<typeof cancelChallengeSchema>) {
  const c = await db().challenge.findUnique({ where: { id } });
  if (!c) throw notFound("찾을 수 없는 챌린지예요.");
  if (c.status === "cancelled" || c.status === "selected") throw new ApiError(409, "FINAL", "이미 끝난 챌린지예요.");
  const updated = await db().$transaction(async (tx) => {
    const res = await tx.challenge.updateMany({ where: { id, status: c.status }, data: { status: "cancelled" } });
    if (res.count !== 1) throw new ApiError(409, "STALE", "그 사이 상태가 바뀌었어요. 새로고침해 주세요.");
    await writeAudit({ actor: admin, action: "challenge.admin-cancel", targetType: "challenge", targetId: id, fromState: c.status, toState: "cancelled", reason: input.reason }, tx);
    await notify(tx, c.ownerId, "challenge", `'${c.title}' 챌린지가 운영 정책에 따라 취소됐어요: ${input.reason}`, `/challenges/${id}`);
    return tx.challenge.findUniqueOrThrow({ where: { id } });
  });
  return toChallenge(updated, []);
}

/* ---------- 신고 ---------- */
export async function listReports(status?: string) {
  const st = status === "taken-down" ? "taken_down" : status;
  const rows = await db().report.findMany({
    where: st ? { status: st as never } : {},
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { song: { select: { id: true, title: true, number: true, moderationStatus: true } }, cover: { select: { id: true, status: true, songId: true, url: true } } },
  });
  const dtos = await reportDtos(rows);
  return dtos.map((d, i) => ({
    ...d,
    song: rows[i].song ? { ...rows[i].song!, moderationStatus: rows[i].song!.moderationStatus === "taken_down" ? "taken-down" : "active" } : null,
    cover: rows[i].cover,
  }));
}

/* ---------- 감사 로그 ---------- */
export const logQuerySchema = z.object({
  targetType: z.string().max(20).optional(),
  targetId: z.string().max(40).optional(),
  action: z.string().max(40).optional(),
  cursor: z.string().max(40).optional(),
});

export async function listLogs(params: z.infer<typeof logQuerySchema>) {
  const rows = await readAudit({
    where: {
      ...(params.targetType ? { targetType: params.targetType } : {}),
      ...(params.targetId ? { targetId: params.targetId } : {}),
      ...(params.action ? { action: { startsWith: params.action } } : {}),
    },
    orderBy: [{ at: "desc" }, { id: "desc" }],
    take: 101,
    ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, 100);
  return {
    logs: page.map((l) => ({
      id: l.id, at: l.at.toISOString(), actor: l.actorLabel, actorRole: l.actorRole, action: l.action, targetType: l.targetType,
      targetId: l.targetId, from: l.fromState, to: l.toState, reason: l.reason,
    })),
    nextCursor: rows.length > 100 ? page[page.length - 1].id : null,
  };
}
