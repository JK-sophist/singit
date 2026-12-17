/** 서비스 공통: 공개 조건, 챌린지 자동 마감, 알림, 사용자 묶음 */
import type { Prisma } from "@/generated/prisma/client";
import type { User } from "@/lib/types";
import { writeAudit } from "../audit";
import { db } from "../db";
import { publicUser } from "../users";
import type { SessionUser } from "../session";

type Tx = Prisma.TransactionClient;

/** 공개 곡 조건: 권리 확인됨 + 게시중단 아님 (src/lib/domain.ts isPublic과 같은 규칙) */
export const PUBLIC_SONG = { rightsStatus: "confirmed", moderationStatus: "active" } as const satisfies Prisma.SongWhereInput;

export function canSeeSong(song: { creatorId: string; rightsStatus: string; moderationStatus: string }, viewer: SessionUser | null): boolean {
  if (song.rightsStatus === "confirmed" && song.moderationStatus === "active") return true;
  if (!viewer) return false;
  return viewer.role === "ADMIN" || viewer.id === song.creatorId;
}

/** 마감 시각이 지난 'open' 챌린지를 'closed'로 바꾼다(읽기·쓰기 전에 호출, 서버 시각 기준). */
export async function closeExpiredChallenges(now = new Date()): Promise<number> {
  const expired = await db().challenge.findMany({ where: { status: "open", deadline: { lt: now } }, select: { id: true } });
  for (const { id } of expired) {
    await db().$transaction(async (tx) => {
      const r = await tx.challenge.updateMany({ where: { id, status: "open", deadline: { lt: now } }, data: { status: "closed" } });
      if (r.count === 1) {
        await writeAudit({ actor: null, action: "challenge.auto-close", targetType: "challenge", targetId: id, fromState: "open", toState: "closed", reason: "마감 시각이 지나 자동 마감" }, tx);
      }
    });
  }
  return expired.length;
}

export async function notify(tx: Tx, userId: string, kind: "cover" | "challenge" | "rights" | "report" | "system", text: string, href: string) {
  // 탈퇴한 회원에게는 알림을 새로 쌓지 않는다
  if (await tx.user.count({ where: { id: userId, status: "WITHDRAWN" } })) return;
  await tx.notification.create({ data: { userId, kind, text: text.slice(0, 200), href } });
}

export async function usersByIds(ids: Iterable<string>): Promise<User[]> {
  const list = Array.from(new Set(ids));
  if (list.length === 0) return [];
  const rows = await db().user.findMany({ where: { id: { in: list } }, select: { id: true, handle: true, name: true, bio: true, status: true } });
  return rows.map(publicUser);
}
