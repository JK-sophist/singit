/** 감사 로그 기록(append-only). 수정·삭제 API는 없고, DB 트리거가 UPDATE·DELETE를 막는다. */
import type { AuditLog, Prisma } from "@/generated/prisma/client";
import { db } from "./db";
import type { SessionUser } from "./session";

type Tx = Prisma.TransactionClient;

export interface AuditInput {
  actor: SessionUser | null;
  action: string;
  targetType: string;
  targetId: string;
  fromState?: string | null;
  toState?: string | null;
  reason?: string;
  meta?: Prisma.InputJsonValue;
}

export function actorLabel(actor: SessionUser | null): string {
  if (!actor) return "시스템";
  return actor.role === "ADMIN" ? `운영자 ${actor.name}` : actor.name;
}

export async function writeAudit(input: AuditInput, tx: Tx = db()): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorId: input.actor?.id ?? null,
      actorLabel: actorLabel(input.actor),
      actorRole: input.actor ? input.actor.role.toLowerCase() : "system",
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      // DB 열거형 이름(taken_down)이 아니라 API·화면과 같은 표기(taken-down)로 남긴다
      fromState: stateLabel(input.fromState),
      toState: stateLabel(input.toState),
      reason: (input.reason ?? "").slice(0, 500),
      meta: input.meta,
    },
  });
}

const stateLabel = (v: string | null | undefined) => (v == null ? null : v.replace(/_/g, "-"));

/** 탈퇴한 회원의 표시 이름(D-46) */
export const WITHDRAWN_NAME = "탈퇴한 회원";

/**
 * 감사 로그 읽기. 로그는 고칠 수 없으므로(트리거) 처리 당시 이름이 DB에 남는다.
 * 탈퇴한 회원의 이름은 여기서 가려서 내보낸다 → 화면·API에 쓸 때는 auditLog를 직접 조회하지 말고 이 함수를 쓴다.
 */
export async function readAudit(args: Prisma.AuditLogFindManyArgs): Promise<AuditLog[]> {
  const rows = (await db().auditLog.findMany(args)) as AuditLog[];
  const ids = [...new Set(rows.flatMap((r) => r.actorId ?? []))];
  if (!ids.length) return rows;
  const gone = new Set((await db().user.findMany({ where: { id: { in: ids }, status: "WITHDRAWN" }, select: { id: true } })).map((u) => u.id));
  return rows.map((r) => (r.actorId && gone.has(r.actorId) ? { ...r, actorLabel: WITHDRAWN_NAME } : r));
}
