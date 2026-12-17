/**
 * 게시물의 최종 게시 상태 계산(검수 P2-01).
 * 게시 상태는 '한 신고의 처리 결과'가 아니라 그 게시물에 남아 있는 모든 제재 원인의 합이다.
 *  - 곡: 운영자 직접 숨김(adminHidden) 또는 게시중단·소명 중인 신고(taken_down, appealed)가 하나라도 있으면 taken_down
 *    곡은 창작자가 탈퇴해도 taken_down(D-46). 운영자 숨김 해제나 소명 수용으로도 다시 공개되지 않는다
 *  - 커버: 운영자 직접 내림(adminRemoved) 또는 게시중단·소명 중인 신고 → removed / 검토 중 신고 → reported / 그 외 valid
 * 같은 게시물에 대한 처리는 행 잠금(SELECT … FOR UPDATE)으로 한 줄로 세운다. 그래서 동시에 처리해도
 * 각 트랜잭션은 앞선 처리가 끝난(커밋된) 신고 상태를 보고 다시 계산한다.
 */
import type { Prisma } from "@/generated/prisma/client";
import { writeAudit } from "../audit";
import type { SessionUser } from "../session";

type Tx = Prisma.TransactionClient;

export const SANCTION_STATUSES = ["taken_down", "appealed"] as const;

export async function lockSong(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "Song" WHERE id = ${id} FOR UPDATE`;
}

export async function lockCover(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "Cover" WHERE id = ${id} FOR UPDATE`;
}

export interface SongModeration {
  from: "active" | "taken_down";
  to: "active" | "taken_down";
  adminHidden: boolean;
  /** 게시중단·소명 중인 신고 수 */
  openTakedowns: number;
  rightsConfirmed: boolean;
  /** 지금 누구나 볼 수 있는가(권리 확인 + 게시 중) */
  isPublic: boolean;
  /** 비공개로 남은 이유(사람이 읽는 문장 조각) */
  blockers: string[];
}

export async function recomputeSong(tx: Tx, actor: SessionUser | null, songId: string, reason: string, meta: Prisma.InputJsonObject = {}): Promise<SongModeration> {
  const s = await tx.song.findUniqueOrThrow({ where: { id: songId }, include: { creator: { select: { status: true } } } });
  const withdrawn = s.creator.status === "WITHDRAWN";
  const openTakedowns = await tx.report.count({ where: { songId, status: { in: [...SANCTION_STATUSES] } } });
  const to = withdrawn || s.adminHidden || openTakedowns > 0 ? "taken_down" : "active";
  if (to !== s.moderationStatus) {
    await tx.song.update({ where: { id: songId }, data: { moderationStatus: to } });
    await writeAudit(
      { actor, action: "song.moderate", targetType: "song", targetId: songId, fromState: s.moderationStatus, toState: to, reason, meta: { ...meta, adminHidden: s.adminHidden, openTakedowns } },
      tx,
    );
  }
  const rightsConfirmed = s.rightsStatus === "confirmed";
  const blockers: string[] = [];
  if (withdrawn) blockers.push("창작자 탈퇴");
  if (openTakedowns > 0) blockers.push(`게시중단·소명 중인 신고 ${openTakedowns}건`);
  if (s.adminHidden) blockers.push("운영자 직접 숨김");
  if (!rightsConfirmed) blockers.push(s.rightsStatus === "pending" ? "권리 확인 대기" : "권리 정보 보완 요청");
  return { from: s.moderationStatus, to, adminHidden: s.adminHidden, openTakedowns, rightsConfirmed, isPublic: to === "active" && rightsConfirmed, blockers };
}

export interface CoverModeration {
  from: "valid" | "reported" | "removed";
  to: "valid" | "reported" | "removed";
  adminRemoved: boolean;
  openTakedowns: number;
  reviewing: number;
  isPublic: boolean;
  blockers: string[];
}

export async function recomputeCover(tx: Tx, actor: SessionUser | null, coverId: string, reason: string, meta: Prisma.InputJsonObject = {}): Promise<CoverModeration> {
  const c = await tx.cover.findUniqueOrThrow({ where: { id: coverId } });
  const [openTakedowns, reviewing] = await Promise.all([
    tx.report.count({ where: { coverId, status: { in: [...SANCTION_STATUSES] } } }),
    tx.report.count({ where: { coverId, status: "reviewing" } }),
  ]);
  const to = c.adminRemoved || openTakedowns > 0 ? "removed" : reviewing > 0 ? "reported" : "valid";
  if (to !== c.status) {
    await tx.cover.update({ where: { id: coverId }, data: { status: to } });
    await writeAudit(
      { actor, action: "cover.moderate", targetType: "cover", targetId: coverId, fromState: c.status, toState: to, reason, meta: { ...meta, adminRemoved: c.adminRemoved, openTakedowns, reviewing } },
      tx,
    );
  }
  const blockers: string[] = [];
  if (openTakedowns > 0) blockers.push(`게시중단·소명 중인 신고 ${openTakedowns}건`);
  if (c.adminRemoved) blockers.push("운영자 직접 내림");
  if (to === "reported") blockers.push(`검토 중인 신고 ${reviewing}건`);
  return { from: c.status, to, adminRemoved: c.adminRemoved, openTakedowns, reviewing, isPublic: to === "valid", blockers };
}
