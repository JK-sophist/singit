/** 커버(SNS 링크) 등록. 서버는 링크 주소로 요청하지 않는다(SSRF 차단). */
import { z } from "zod";
import { checkChallengeEntry, validateSnsUrl } from "@/lib/domain";
import { writeAudit } from "../audit";
import { db } from "../db";
import { ApiError, badRequest, conflict, notFound } from "../errors";
import { toChallenge, toCover } from "../serialize";
import type { SessionUser } from "../session";
import { canSeeSong, closeExpiredChallenges, notify } from "./common";

export const coverSchema = z.object({
  songId: z.string().min(1).max(40),
  url: z.string().max(500, "주소가 너무 길어요."),
  note: z.string().trim().max(200, "한마디는 200자 이하로 써 주세요.").optional().default(""),
  challengeId: z.string().min(1).max(40).optional().nullable(),
});

export async function createCover(viewer: SessionUser, input: z.infer<typeof coverSchema>) {
  const sns = validateSnsUrl(input.url);
  if (!sns.ok) throw badRequest(sns.error, { url: sns.error });
  const song = await db().song.findUnique({ where: { id: input.songId } });
  if (!song || !canSeeSong(song, null)) throw notFound("찾을 수 없는 곡이에요.");
  if (song.coverPolicy !== "open") throw new ApiError(409, "COVER_CLOSED", "이 곡은 지금 커버를 받지 않아요.");

  let challengeId: string | null = null;
  if (input.challengeId) {
    await closeExpiredChallenges();
    const ch = await db().challenge.findUnique({ where: { id: input.challengeId } });
    const list = ch && ch.status !== "draft" ? [toChallenge(ch, [])] : [];
    // 서버 시각으로 챌린지 상태·마감·곡 일치를 다시 검사(A01/A04)
    const check = checkChallengeEntry(list, input.challengeId, input.songId, Date.now());
    if (!check.ok) throw new ApiError(409, "CHALLENGE_CLOSED", check.error, { challengeId: check.error });
    challengeId = check.challenge.id;
  }

  const dupe = await db().cover.findUnique({ where: { songId_videoKey: { songId: song.id, videoKey: sns.videoKey } } });
  if (dupe) throw conflict("이미 등록된 영상이에요.", { url: "이미 등록된 영상이에요." });

  try {
    const c = await db().$transaction(async (tx) => {
      const created = await tx.cover.create({
        data: { songId: song.id, singerId: viewer.id, url: sns.normalized, videoKey: sns.videoKey, platform: sns.platform, note: input.note, challengeId },
      });
      await writeAudit({ actor: viewer, action: "cover.create", targetType: "cover", targetId: created.id, toState: "valid", meta: { songId: song.id, challengeId } }, tx);
      if (song.creatorId !== viewer.id) {
        await notify(tx, song.creatorId, "cover", `${viewer.name}님이 '${song.title}' 커버를 등록했어요.`, `/songs/${song.id}`);
      }
      return created;
    });
    return toCover(c);
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") throw conflict("이미 등록된 영상이에요.", { url: "이미 등록된 영상이에요." });
    throw e;
  }
}
