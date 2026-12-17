/**
 * 회원 탈퇴(D-46)와 비밀번호 재설정(D-47).
 * 탈퇴: 이름·이메일·아이디·소개·비밀번호를 지우고, 곡은 비공개로, 커버와 처리 이력은 '탈퇴한 회원'으로 남긴다. 되돌릴 수 없다.
 */
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { WITHDRAWN_NAME, writeAudit } from "../audit";
import { db } from "../db";
import { env } from "../env";
import { ApiError, badRequest } from "../errors";
import { log } from "../log";
import { mailEnabled, sendMail } from "../mail";
import { hashPassword, verifyPassword } from "../password";
import { newToken, sha256, type SessionUser } from "../session";
import { assertPasswordAllowed, emailSchema, passwordSchema } from "../users";
import { notify } from "./common";
import { lockSong, recomputeSong } from "./moderation";

/* ---------- 탈퇴 ---------- */
export const withdrawSchema = z.object({
  password: z.string().min(1, "비밀번호를 입력해 주세요.").max(128),
  confirm: z.literal(true, { message: "안내를 읽고 동의해 주세요." }),
});

export async function withdraw(viewer: SessionUser, password: string): Promise<void> {
  if (viewer.role === "ADMIN") throw new ApiError(409, "ADMIN", "운영자 계정은 탈퇴할 수 없어요. 다른 운영자가 운영자 권한을 푼 뒤 탈퇴해 주세요.");
  if (viewer.isDemo) throw new ApiError(409, "DEMO", "시연 계정은 탈퇴할 수 없어요.");
  const before = await db().user.findUniqueOrThrow({ where: { id: viewer.id } });
  if (!before.passwordHash || !(await verifyPassword(password, before.passwordHash))) {
    throw badRequest("비밀번호가 맞지 않아요.", { password: "비밀번호가 맞지 않아요." });
  }
  await withdrawUser({ ...viewer, passwordHash: before.passwordHash }, "회원 탈퇴");
}

/**
 * 비밀번호 확인이 끝난 탈퇴 처리. 백업에서 복구한 뒤 이미 탈퇴했던 회원을 다시 처리할 때도 쓴다(scripts/reapply-withdrawals.ts).
 * 처음 읽은 권한·비밀번호 해시가 그 사이 바뀌었으면 409.
 */
export async function withdrawUser(viewer: SessionUser & { passwordHash: string | null }, reason: string): Promise<void> {
  await db().$transaction(
    async (tx) => {
      // 상태부터 바꾼다: 아래 곡 재계산이 '창작자 탈퇴'를 보고, 겹친 두 번째 탈퇴·권한 변경은 여기서 걸린다
      const r = await tx.user.updateMany({
        where: { id: viewer.id, status: { not: "WITHDRAWN" }, role: viewer.role, passwordHash: viewer.passwordHash },
        data: { role: "USER", status: "WITHDRAWN", withdrawnAt: new Date(), name: WITHDRAWN_NAME, bio: "", passwordHash: null },
      });
      if (r.count !== 1) throw new ApiError(409, "STALE", "그 사이 계정 상태가 바뀌었어요. 다시 로그인해 주세요.");
      const masked: SessionUser = { id: viewer.id, email: "", handle: "", name: WITHDRAWN_NAME, bio: "", role: "USER", isDemo: viewer.isDemo, sessionId: "" };

      const challenges = await tx.challenge.findMany({ where: { ownerId: viewer.id, status: { in: ["draft", "open", "closed"] } } });
      for (const c of challenges) {
        await tx.challenge.update({ where: { id: c.id }, data: { status: "cancelled" } });
        await writeAudit({ actor: masked, action: "challenge.cancelled", targetType: "challenge", targetId: c.id, fromState: c.status, toState: "cancelled", reason: "창작자 탈퇴" }, tx);
        const entrants = await tx.cover.findMany({ where: { challengeId: c.id, status: { not: "removed" }, singerId: { not: viewer.id } }, select: { singerId: true }, distinct: ["singerId"] });
        for (const e of entrants) await notify(tx, e.singerId, "challenge", `'${c.title}' 챌린지가 창작자 탈퇴로 취소됐어요. 곡도 비공개로 바뀌었어요.`, "/my");
      }

      const songs = await tx.song.findMany({ where: { creatorId: viewer.id }, select: { id: true }, orderBy: { id: "asc" } });
      for (const s of songs) {
        await lockSong(tx, s.id);
        await recomputeSong(tx, masked, s.id, "창작자 탈퇴");
      }

      // 남의 알림에 적힌 내 이름도 가린다. 등록 당시 이름은 커버 등록 기록에 있다(그 뒤 이름을 바꿨을 수 있음)
      const covers = await tx.cover.findMany({ where: { singerId: viewer.id }, select: { id: true, songId: true } });
      const logs = await tx.auditLog.findMany({ where: { targetType: "cover", action: "cover.create", targetId: { in: covers.map((c) => c.id) } }, select: { targetId: true, actorLabel: true } });
      for (const l of logs) {
        const name = l.actorLabel.replace(/^운영자 /, "");
        const rows = await tx.notification.findMany({ where: { kind: "cover", href: `/songs/${covers.find((c) => c.id === l.targetId)!.songId}`, text: { startsWith: `${name}님이 ` } }, select: { id: true, text: true } });
        for (const n of rows) await tx.notification.update({ where: { id: n.id }, data: { text: WITHDRAWN_NAME + n.text.slice(name.length).replace(/^님이/, "이") } });
      }

      await tx.session.deleteMany({ where: { userId: viewer.id } });
      await tx.passwordReset.deleteMany({ where: { userId: viewer.id } });
      await tx.queueItem.deleteMany({ where: { userId: viewer.id } });
      await tx.notification.deleteMany({ where: { userId: viewer.id } });
      await tx.rateLimitBucket.deleteMany({ where: { key: `login:acct:${viewer.email}` } });
      await writeAudit({ actor: masked, action: "user.withdraw", targetType: "user", targetId: viewer.id, fromState: "ACTIVE", toState: "WITHDRAWN", reason, meta: { songs: songs.length, covers: covers.length, cancelledChallenges: challenges.length } }, tx);
      // 고유 열(이메일·아이디)은 마지막에 바꾼다: 강한 행 잠금을 곡 잠금보다 먼저 잡으면 커버 등록과 서로 기다릴 수 있다
      await tx.user.update({ where: { id: viewer.id }, data: { email: `${viewer.id}@withdrawn.invalid`, handle: `withdrawn_${randomBytes(5).toString("hex")}` } });
    },
    { timeout: 30_000 },
  );
  log.info("user.withdrawn", { userId: viewer.id });
}

/* ---------- 비밀번호 재설정 ---------- */
const RESET_MINUTES = 30;

export const resetRequestSchema = z.object({ email: emailSchema });
export const resetConfirmSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/, "링크가 올바르지 않아요."), password: passwordSchema });

export function assertMailReady() {
  if (!mailEnabled()) throw new ApiError(503, "MAIL_DISABLED", "지금은 재설정 메일을 보낼 수 없어요. 메일 발송이 아직 연결되지 않았어요.");
}

/** 응답을 보낸 뒤 실행한다(가입 여부가 응답 시간으로 드러나지 않게). 보낼 대상이 아니면 조용히 끝난다 */
export async function sendResetMail(email: string): Promise<void> {
  const u = await db().user.findUnique({ where: { email } });
  if (!u || u.status !== "ACTIVE" || !u.passwordHash || u.isDemo) return;
  const token = newToken();
  await db().$transaction([
    // 새 링크를 만들면 앞서 보낸 링크는 못 쓴다. 만료된 것도 함께 정리
    db().passwordReset.deleteMany({ where: { OR: [{ userId: u.id }, { expiresAt: { lte: new Date() } }] } }),
    db().passwordReset.create({ data: { userId: u.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000) } }),
  ]);
  // 토큰은 # 뒤에 둔다: 서버·프록시 접속 기록과 Referer에 남지 않는다. 주소는 요청 헤더가 아니라 설정값만 쓴다
  const link = `${env().SINGIT_PUBLIC_URL}/password-reset#token=${token}`;
  await sendMail(
    "password-reset",
    u.email,
    "비밀번호 재설정",
    `아래 주소를 열어 새 비밀번호를 정해 주세요.\n${RESET_MINUTES}분 동안 한 번만 쓸 수 있어요.\n\n${link}\n\n요청하지 않았다면 이 메일을 무시하세요. 비밀번호는 바뀌지 않아요.\n이 주소를 다른 사람에게 알려 주지 마세요.\n`,
  );
}

/** 새 비밀번호 저장, 모든 기기 로그아웃. 알림 메일을 보낼 주소를 돌려준다 */
export async function confirmReset(input: z.infer<typeof resetConfirmSchema>): Promise<string> {
  const invalid = () => new ApiError(400, "RESET_INVALID", "링크가 만료됐거나 이미 쓴 링크예요. 재설정 메일을 다시 요청해 주세요.");
  const tokenHash = sha256(input.token);
  const row = await db().passwordReset.findUnique({ where: { tokenHash }, include: { user: true } });
  if (!row || row.expiresAt.getTime() <= Date.now() || row.user.status !== "ACTIVE") throw invalid();
  const u = row.user;
  assertPasswordAllowed(input.password, u);
  // 운영자 생성 명령과 같은 기준
  if (u.role === "ADMIN" && input.password.length < 12) throw badRequest("운영자 비밀번호는 12자 이상이어야 해요.", { password: "운영자 비밀번호는 12자 이상이어야 해요." });
  const passwordHash = await hashPassword(input.password);
  await db().$transaction(async (tx) => {
    // 같은 링크를 동시에 써도 한 번만 성공한다
    const used = await tx.passwordReset.deleteMany({ where: { tokenHash, expiresAt: { gt: new Date() } } });
    const changed = used.count === 1 ? await tx.user.updateMany({ where: { id: u.id, status: "ACTIVE" }, data: { passwordHash } }) : used;
    if (changed.count !== 1) throw invalid();
    await tx.passwordReset.deleteMany({ where: { userId: u.id } });
    await tx.session.deleteMany({ where: { userId: u.id } });
    await tx.rateLimitBucket.deleteMany({ where: { key: `login:acct:${u.email}` } });
    await writeAudit({ actor: { ...u, sessionId: "" }, action: "user.password-reset", targetType: "user", targetId: u.id, reason: "메일 링크로 비밀번호 재설정" }, tx);
  });
  return u.email;
}

export function sendPasswordChangedMail(email: string) {
  return sendMail("password-changed", email, "비밀번호가 바뀌었어요", "SINGIT 비밀번호가 바뀌었고, 모든 기기에서 로그아웃됐어요.\n직접 바꾸지 않았다면 로그인 화면의 ‘비밀번호를 잊었나요?’로 바로 다시 바꿔 주세요.\n");
}
