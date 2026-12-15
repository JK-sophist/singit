/** 신고·게시중단·소명. 신고 접수만으로 게시물이 내려가지 않는다. 처리는 운영자만, 모든 처리는 감사 로그에 남는다. */
import { z } from "zod";
import type { Report as DbReport } from "@/generated/prisma/client";
import { writeAudit } from "../audit";
import { db } from "../db";
import { ApiError, conflict, forbidden, notFound } from "../errors";
import { REPORT_REASON_KEY, toReport } from "../serialize";
import type { SessionUser } from "../session";
import { canSeeSong, notify } from "./common";
import { lockCover, lockSong, recomputeCover, recomputeSong } from "./moderation";

const clean = (max: number) => z.string().trim().max(max).refine((s) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s), "쓸 수 없는 문자가 있어요.");

export const reportSchema = z.object({
  targetType: z.enum(["song", "cover"]),
  targetId: z.string().min(1).max(40),
  reason: z.enum(["권리 침해", "부적절한 콘텐츠", "스팸", "기타"], { message: "신고 사유를 고르세요." }),
  detail: clean(1000).optional().default(""),
});

export const appealSchema = z.object({ text: clean(1000).pipe(z.string().min(5, "소명 내용을 5자 이상 적어 주세요.")) });

/** 판단 근거가 필요한 처리(게시중단·기각·소명 수용·소명 기각)는 사유 필수. '검토 시작'만 선택(소명 요청 안내 문구가 대신함). 검수 P2-05 */
export const REASON_REQUIRED_ACTIONS = ["takedown", "dismiss", "restore", "uphold"] as const;
export const REASON_MIN = 2;
export const reportActionSchema = z
  .object({
    action: z.enum(["review", "takedown", "dismiss", "restore", "uphold"], { message: "알 수 없는 처리예요." }),
    reason: clean(300).optional().default(""),
  })
  .superRefine((v, ctx) => {
    if ((REASON_REQUIRED_ACTIONS as readonly string[]).includes(v.action) && v.reason.length < REASON_MIN) {
      ctx.addIssue({ code: "custom", path: ["reason"], message: "처리 사유를 2자 이상 적어 주세요. 당사자 이력과 기록에 남아요." });
    }
  });

const ACTION_LABEL = {
  review: "검토 시작, 당사자에게 소명 요청",
  takedown: "게시중단 결정",
  dismiss: "신고 기각, 게시 유지",
  restore: "소명 수용, 게시 복구",
  uphold: "소명 검토 결과 게시중단 유지",
} as const;

export async function reportDtos(rows: DbReport[]) {
  const logs = rows.length
    ? await db().auditLog.findMany({ where: { targetType: "report", targetId: { in: rows.map((r) => r.id) } }, orderBy: { at: "asc" } })
    : [];
  return rows.map((r) => toReport(r, logs));
}

export async function createReport(viewer: SessionUser, input: z.infer<typeof reportSchema>) {
  let songId: string | null = null;
  let coverId: string | null = null;
  if (input.targetType === "song") {
    const s = await db().song.findUnique({ where: { id: input.targetId } });
    if (!s || !canSeeSong(s, null)) throw notFound("찾을 수 없는 곡이에요.");
    songId = s.id;
  } else {
    const c = await db().cover.findUnique({ where: { id: input.targetId }, include: { song: true } });
    if (!c || c.status === "removed" || !canSeeSong(c.song, null)) throw notFound("찾을 수 없는 커버예요.");
    coverId = c.id;
  }
  const open = await db().report.findFirst({
    where: { reporterId: viewer.id, songId, coverId, status: { in: ["received", "reviewing"] } },
    select: { id: true },
  });
  if (open) throw conflict("이미 신고한 게시물이에요. 운영자가 확인하고 있어요.");
  const r = await db().$transaction(async (tx) => {
    const created = await tx.report.create({
      data: { targetType: input.targetType, songId, coverId, reason: REPORT_REASON_KEY[input.reason], detail: input.detail, reporterId: viewer.id },
    });
    await writeAudit({ actor: viewer, action: "report.create", targetType: "report", targetId: created.id, toState: "received", reason: "신고 접수" }, tx);
    return created;
  });
  return (await reportDtos([r]))[0];
}

/** 게시물 당사자(곡 창작자·커버 가창자) */
async function targetOwner(r: DbReport): Promise<{ ownerId: string; title: string; href: string } | null> {
  if (r.songId) {
    const s = await db().song.findUnique({ where: { id: r.songId } });
    return s ? { ownerId: s.creatorId, title: `곡 '${s.title}'`, href: `/my/songs/${s.id}` } : null;
  }
  if (r.coverId) {
    const c = await db().cover.findUnique({ where: { id: r.coverId }, include: { song: true } });
    return c ? { ownerId: c.singerId, title: `'${c.song.title}' 커버`, href: "/my" } : null;
  }
  return null;
}

/** 내 게시물에 대한 신고 중 결과가 나온 것(게시중단·소명·복구). 소명 화면에 쓴다. */
export async function reportsAboutMe(viewer: SessionUser) {
  const rows = await db().report.findMany({
    where: {
      status: { in: ["taken_down", "appealed", "restored"] },
      OR: [{ song: { creatorId: viewer.id } }, { cover: { singerId: viewer.id } }],
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  // 신고자 정보는 당사자에게 보여 주지 않는다(toReport는 reporterId를 내보내지 않음)
  return reportDtos(rows);
}

export async function appeal(viewer: SessionUser, id: string, input: z.infer<typeof appealSchema>) {
  const r = await db().report.findUnique({ where: { id } });
  if (!r) throw notFound("찾을 수 없는 신고예요.");
  const owner = await targetOwner(r);
  if (owner?.ownerId !== viewer.id) throw forbidden("내 게시물에 대한 처리만 소명할 수 있어요.");
  if (r.status !== "taken_down") throw new ApiError(409, "NOT_APPEALABLE", "게시중단된 경우에만 소명할 수 있어요.");
  const updated = await db().$transaction(async (tx) => {
    const res = await tx.report.updateMany({ where: { id, status: "taken_down" }, data: { status: "appealed", appealText: input.text, appealedAt: new Date() } });
    if (res.count !== 1) throw new ApiError(409, "STALE", "그 사이 처리 상태가 바뀌었어요. 새로고침해 주세요.");
    await writeAudit({ actor: viewer, action: "report.appeal", targetType: "report", targetId: id, fromState: "taken-down", toState: "appealed", reason: "당사자 소명 제출" }, tx);
    return tx.report.findUniqueOrThrow({ where: { id } });
  });
  return (await reportDtos([updated]))[0];
}

const ALLOWED: Record<z.infer<typeof reportActionSchema>["action"], { from: DbReport["status"][]; to: DbReport["status"] }> = {
  review: { from: ["received"], to: "reviewing" },
  takedown: { from: ["received", "reviewing"], to: "taken_down" },
  dismiss: { from: ["received", "reviewing"], to: "dismissed" },
  restore: { from: ["appealed"], to: "restored" },
  uphold: { from: ["appealed"], to: "taken_down" },
};

/** 운영자 신고 처리. 신고 상태를 바꾼 뒤 게시물의 최종 상태를 남은 제재 전체로 다시 계산한다(검수 P2-01) */
export async function actOnReport(admin: SessionUser, id: string, input: z.infer<typeof reportActionSchema>) {
  const r0 = await db().report.findUnique({ where: { id } });
  if (!r0) throw notFound("찾을 수 없는 신고예요.");
  const rule = ALLOWED[input.action];
  const owner = await targetOwner(r0);
  const reasonText = input.reason ? `${ACTION_LABEL[input.action]}: ${input.reason}` : ACTION_LABEL[input.action];
  const { updated, target } = await db().$transaction(async (tx) => {
    // 같은 게시물의 다른 처리와 한 줄로 세운다. 잠근 뒤 신고 상태를 다시 읽어 판단한다
    if (r0.songId) await lockSong(tx, r0.songId);
    if (r0.coverId) await lockCover(tx, r0.coverId);
    const r = await tx.report.findUniqueOrThrow({ where: { id } });
    if (!rule.from.includes(r.status)) throw new ApiError(409, "INVALID_TRANSITION", "지금 상태에서는 할 수 없는 처리예요. 새로고침해 주세요.");
    const res = await tx.report.updateMany({ where: { id, status: r.status }, data: { status: rule.to } });
    if (res.count !== 1) throw new ApiError(409, "STALE", "그 사이 처리 상태가 바뀌었어요. 새로고침해 주세요.");
    await writeAudit({ actor: admin, action: `report.${input.action}`, targetType: "report", targetId: id, fromState: r.status, toState: rule.to, reason: reasonText }, tx);
    const meta = { reportId: id, reportAction: input.action };
    const target = r.songId
      ? await recomputeSong(tx, admin, r.songId, reasonText, meta)
      : r.coverId
        ? await recomputeCover(tx, admin, r.coverId, reasonText, meta)
        : null;
    if (owner && target && (input.action === "takedown" || input.action === "restore" || input.action === "uphold")) {
      // '소명 수용'과 '실제 공개'를 구분해 알린다
      const text =
        input.action === "takedown"
          ? `${owner.title}이(가) 신고 처리 결과 게시중단됐어요. 사유: ${input.reason}. MY에서 소명할 수 있어요.`
          : input.action === "restore"
            ? target.isPublic
              ? `${owner.title} 소명이 받아들여져 다시 공개됐어요.`
              : `${owner.title} 소명이 받아들여졌어요. 다만 ${target.blockers.join(", ")} 때문에 아직 공개되지 않아요.`
            : `${owner.title} 소명을 검토했지만 게시중단을 유지해요. 사유: ${input.reason}`;
      await notify(tx, owner.ownerId, "report", text, owner.href);
    }
    return { updated: await tx.report.findUniqueOrThrow({ where: { id } }), target };
  });
  const dto = (await reportDtos([updated]))[0];
  return {
    ...dto,
    target: target
      ? { state: "to" in target ? (target.to === "taken_down" ? "taken-down" : target.to) : null, isPublic: target.isPublic, blockers: target.blockers }
      : null,
  };
}
