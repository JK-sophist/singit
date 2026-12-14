import { api, readJson } from "@/server/http";
import { moderateSong, moderationSchema } from "@/server/services/admin";
import { assertId } from "@/server/services/me";

/** 게시 관리: taken-down(숨김) | active(복구). 사유 필수 */
export const POST = api<{ id: string }, "admin">({ auth: "admin" }, async ({ req, params, user }) => {
  assertId(params.id);
  return moderateSong(user, params.id, await readJson(req, moderationSchema));
});
