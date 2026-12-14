import { api } from "@/server/http";
import { reportsAboutMe } from "@/server/services/reports";
import { assertId } from "@/server/services/me";
import { getOwnSong } from "@/server/services/songs";

/** 내 곡 관리(소유자 전용). 남의 곡은 공개 여부와 상관없이 비공개 정보를 주지 않는다(IDOR 방지). */
export const GET = api<{ id: string }, "user">({ auth: "user" }, async ({ params, user }) => {
  assertId(params.id);
  const bundle = await getOwnSong(user, params.id);
  const reports = (await reportsAboutMe(user)).filter((r) => r.target.type === "song" && r.target.id === params.id);
  return { ...bundle, reports };
});
