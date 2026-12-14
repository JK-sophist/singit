/** 감사 로그 기록(append-only). 수정·삭제 API는 없고, DB 트리거가 UPDATE·DELETE를 막는다. */
import type { Prisma } from "@/generated/prisma/client";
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
      fromState: input.fromState ?? null,
      toState: input.toState ?? null,
      reason: (input.reason ?? "").slice(0, 500),
      meta: input.meta,
    },
  });
}
